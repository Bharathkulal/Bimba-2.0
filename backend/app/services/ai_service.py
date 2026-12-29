"""
app/services/ai_service.py
--------------------------
Multi-provider AI Gateway for BIMBA AI 2.0.
Strict provider fallback chain:
    1. Google Gemini (gemini-2.5-flash)
    2. Groq LPU (openai/gpt-oss-120b)
    3. OpenRouter Gateway (openrouter/free)

Handles missing/placeholder keys, timeouts, rate limits, and malformed JSON gracefully.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Dict, List, Optional

import httpx
from app.core.config import settings
from app.services.devops_logger import schedule_devops_log

logger = logging.getLogger(__name__)

_PLACEHOLDER_PATTERNS = {
    "",
    "your-gemini-api-key",
    "your-groq-api-key",
    "your-openrouter-api-key",
    "changeme",
    "none",
    "null",
}


class AIGatewayUnavailableError(Exception):
    """Raised when all configured AI providers fail or no valid keys exist."""

    def __init__(self, message: str, attempts: Optional[List[Dict[str, str]]] = None):
        super().__init__(message)
        self.attempts = attempts or []


@dataclass
class AIGatewayResult:
    text: str
    provider: str
    model: str
    latency_ms: int
    attempts: List[Dict[str, str]] = field(default_factory=list)


def _is_valid_key(key: Optional[str]) -> bool:
    if not key:
        return False
    cleaned = key.strip()
    if cleaned.lower() in _PLACEHOLDER_PATTERNS:
        return False
    if cleaned.lower().startswith("your-"):
        return False
    return len(cleaned) >= 10


def extract_json_object(raw_text: str) -> Dict[str, Any]:
    """
    Robustly extract a JSON object from an LLM response that may include markdown code fences.
    """
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("Empty AI response.")

    # Strip ```json ... ``` fences if present
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text, re.IGNORECASE)
    if fenced:
        text = fenced.group(1).strip()

    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    # Try locating outermost { ... }
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        candidate = text[start : end + 1]
        parsed = json.loads(candidate)
        if isinstance(parsed, dict):
            return parsed

    raise ValueError("AI output did not contain a valid JSON object.")


def sanitize_ai_error(message: str) -> str:
    """Strip any accidental API keys, bearer tokens, or query secrets from error strings."""
    cleaned = str(message or "").strip()
    cleaned = re.sub(r"([?&](?:key|api_key|token|secret)=)[^&\s]+", r"\1[REDACTED]", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", r"\1[REDACTED]", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\b(?:AIza|gsk_|sk-or-v1-|sk-)[A-Za-z0-9\-_]{10,}\b", "[REDACTED]", cleaned)
    return cleaned[:240]


class AIGateway:
    """Orchestrates LLM calls across Gemini -> Groq -> OpenRouter."""

    def __init__(self, timeout_seconds: float = 30.0):
        self.timeout = timeout_seconds
        self._runtime_config: Dict[str, Any] = {
            "provider_order": ["gemini", "groq", "openrouter"],
            "enabled_providers": {"gemini": True, "groq": True, "openrouter": True},
            "timeout_seconds": float(timeout_seconds),
            "rate_limit_per_min": 60,
        }
        self._event_sink: Optional[Callable[[Dict[str, Any]], Awaitable[None]]] = None
        self._stats: Dict[str, Any] = {
            "total_requests": 0,
            "successful_requests": 0,
            "failed_requests": 0,
            "timeout_count": 0,
            "fallback_count": 0,
            "last_provider": None,
            "last_status": None,
            "last_request_at": None,
            "providers": {
                "gemini": self._empty_provider_stat(),
                "groq": self._empty_provider_stat(),
                "openrouter": self._empty_provider_stat(),
            },
        }

    @staticmethod
    def _empty_provider_stat() -> Dict[str, Any]:
        return {
            "requests": 0,
            "successes": 0,
            "failures": 0,
            "timeouts": 0,
            "consecutive_failures": 0,
            "total_latency_ms": 0,
            "last_latency_ms": None,
            "last_success_at": None,
            "last_failure_at": None,
            "last_error": None,
            "status": "unknown",
        }

    @staticmethod
    def _is_timeout_error(exc: BaseException) -> bool:
        if isinstance(exc, (asyncio.TimeoutError, TimeoutError, httpx.TimeoutException)):
            return True
        msg = str(exc or "").lower()
        return "timed out" in msg or "timeout" in msg

    def set_runtime_config(self, config: Dict[str, Any]) -> None:
        """Apply validated admin runtime settings to the live fallback chain."""
        valid_ids = ["gemini", "groq", "openrouter"]
        raw_order = config.get("provider_order")
        if isinstance(raw_order, list):
            cleaned = [str(p).lower() for p in raw_order if str(p).lower() in valid_ids]
            for vid in valid_ids:
                if vid not in cleaned:
                    cleaned.append(vid)
            self._runtime_config["provider_order"] = cleaned
        raw_enabled = config.get("enabled_providers")
        if isinstance(raw_enabled, dict):
            self._runtime_config["enabled_providers"] = {
                vid: bool(raw_enabled.get(vid, True)) for vid in valid_ids
            }
        raw_timeout = config.get("timeout_seconds")
        if isinstance(raw_timeout, (int, float)) and 5 <= float(raw_timeout) <= 120:
            self.timeout = float(raw_timeout)
            self._runtime_config["timeout_seconds"] = float(raw_timeout)
        raw_rate = config.get("rate_limit_per_min")
        if isinstance(raw_rate, (int, float)) and 5 <= int(raw_rate) <= 300:
            self._runtime_config["rate_limit_per_min"] = int(raw_rate)

    def get_runtime_config(self) -> Dict[str, Any]:
        return {
            "provider_order": list(self._runtime_config["provider_order"]),
            "enabled_providers": dict(self._runtime_config["enabled_providers"]),
            "timeout_seconds": float(self._runtime_config["timeout_seconds"]),
            "rate_limit_per_min": int(self._runtime_config["rate_limit_per_min"]),
        }

    async def probe_provider(self, provider_id: str) -> Dict[str, Any]:
        """Run a lightweight connectivity test against a single configured provider."""
        pid = str(provider_id or "").strip().lower()
        dispatch = {
            "gemini": self._call_gemini,
            "groq": self._call_groq,
            "openrouter": self._call_openrouter,
        }
        fn = dispatch.get(pid)
        if not fn:
            raise ValueError(f"Unsupported provider: {provider_id}")
        try:
            res = await fn(
                system_prompt="Respond with a single word: OK",
                user_prompt="ping",
                expect_json=False,
            )
            await self._emit_telemetry({
                "provider": pid,
                "model": res.model,
                "status": "success",
                "latency_ms": int(res.latency_ms),
                "fallback_used": False,
                "attempt_count": 1,
                "attempts": [{"provider": pid, "status": "success"}],
                "error_reason": None,
                "expect_json": False,
                "is_health_probe": True,
                "created_at": datetime.now(timezone.utc),
            })
            return {
                "provider": pid,
                "model": res.model,
                "ok": True,
                "latency_ms": int(res.latency_ms),
                "message": f"{pid.title()} responded cleanly in {res.latency_ms}ms.",
            }
        except Exception as exc:
            reason = sanitize_ai_error(str(exc))
            is_timeout = self._is_timeout_error(exc)
            await self._emit_telemetry({
                "provider": pid,
                "model": None,
                "status": "failed",
                "latency_ms": 0,
                "fallback_used": False,
                "attempt_count": 1,
                "attempts": [{"provider": pid, "status": "failed", "reason": reason, "is_timeout": is_timeout}],
                "error_reason": reason,
                "expect_json": False,
                "is_health_probe": True,
                "created_at": datetime.now(timezone.utc),
            })
            return {
                "provider": pid,
                "model": None,
                "ok": False,
                "latency_ms": None,
                "is_timeout": is_timeout,
                "message": reason,
            }

    def set_event_sink(self, sink: Optional[Callable[[Dict[str, Any]], Awaitable[None]]]) -> None:
        """Attach an optional async callback to persist sanitized AI request telemetry."""
        self._event_sink = sink

    def get_configured_providers(self) -> List[Dict[str, Any]]:
        """Return safe configuration flags (booleans & model IDs only — never keys)."""
        return [
            {
                "id": "gemini",
                "name": "Google Gemini",
                "model": "gemini-2.5-flash",
                "priority": 1,
                "configured": _is_valid_key(settings.GEMINI_API_KEY),
            },
            {
                "id": "groq",
                "name": "Groq LPU",
                "model": "openai/gpt-oss-120b",
                "priority": 2,
                "configured": _is_valid_key(settings.GROQ_API_KEY),
            },
            {
                "id": "openrouter",
                "name": "OpenRouter",
                "model": "openrouter/free",
                "priority": 3,
                "configured": _is_valid_key(settings.OPENROUTER_API_KEY),
            },
        ]

    def get_runtime_stats(self) -> Dict[str, Any]:
        """Return a snapshot of in-memory runtime AI gateway telemetry."""
        return {
            **self._stats,
            "providers": {k: dict(v) for k, v in self._stats["providers"].items()},
        }

    def get_provider_monitoring_snapshot(self) -> Dict[str, Any]:
        """Return sanitized Phase 7 provider health, latency, reliability, and fallback metrics."""
        configured_list = self.get_configured_providers()
        configured_map = {p["id"]: p for p in configured_list}
        enabled_map = self._runtime_config.get("enabled_providers") or {}
        order = self._runtime_config.get("provider_order") or ["gemini", "groq", "openrouter"]

        def _iso(v: Any) -> Optional[str]:
            if isinstance(v, datetime):
                return (v.astimezone(timezone.utc) if v.tzinfo else v.replace(tzinfo=timezone.utc)).isoformat()
            return str(v) if v else None

        providers_out: List[Dict[str, Any]] = []
        any_healthy = False
        any_configured = False
        for priority_idx, pid in enumerate(order, start=1):
            meta = configured_map.get(pid)
            if not meta:
                continue
            pstat = self._stats["providers"].get(pid) or self._empty_provider_stat()
            configured = bool(meta["configured"])
            enabled = bool(enabled_map.get(pid, True))
            if configured and enabled:
                any_configured = True
            reqs = int(pstat.get("requests") or 0)
            succ = int(pstat.get("successes") or 0)
            avg_latency = round(float(pstat.get("total_latency_ms") or 0) / succ, 1) if succ else None
            consec_fail = int(pstat.get("consecutive_failures") or 0)
            if not configured:
                p_status = "unconfigured"
            elif not enabled:
                p_status = "disabled"
            elif reqs == 0:
                p_status = "standby"
                any_healthy = True
            elif consec_fail >= 3:
                p_status = "unavailable"
            elif consec_fail > 0:
                p_status = "degraded"
                any_healthy = True
            else:
                p_status = "healthy"
                any_healthy = True
            providers_out.append({
                "id": pid,
                "name": meta["name"],
                "model": meta["model"],
                "priority": priority_idx,
                "configured": configured,
                "enabled": enabled,
                "status": p_status,
                "requests": reqs,
                "successes": succ,
                "failures": int(pstat.get("failures") or 0),
                "timeouts": int(pstat.get("timeouts") or 0),
                "consecutive_failures": consec_fail,
                "avg_latency_ms": avg_latency,
                "last_latency_ms": pstat.get("last_latency_ms"),
                "success_rate_pct": round((succ / reqs) * 100.0, 1) if reqs else None,
                "last_success_at": _iso(pstat.get("last_success_at")),
                "last_failure_at": _iso(pstat.get("last_failure_at")),
                "last_error": sanitize_ai_error(pstat["last_error"]) if pstat.get("last_error") else None,
            })

        all_configured_failing = any_configured and all(
            (not p["configured"]) or (not p["enabled"]) or p["consecutive_failures"] > 0
            for p in providers_out
        )
        overall = (
            "unconfigured"
            if not any_configured
            else "unavailable"
            if (not any_healthy) or (self._stats.get("last_status") == "failed" and all_configured_failing)
            else "healthy"
            if all(
                p["status"] in ("healthy", "standby", "unconfigured", "disabled")
                for p in providers_out
            )
            else "degraded"
        )
        return {
            "status": overall,
            "fallback_chain": list(order),
            "total_requests": int(self._stats.get("total_requests") or 0),
            "successful_requests": int(self._stats.get("successful_requests") or 0),
            "failed_requests": int(self._stats.get("failed_requests") or 0),
            "timeout_count": int(self._stats.get("timeout_count") or 0),
            "fallback_count": int(self._stats.get("fallback_count") or 0),
            "last_provider": self._stats.get("last_provider"),
            "last_status": self._stats.get("last_status"),
            "last_checked_at": _iso(self._stats.get("last_request_at")) or datetime.now(timezone.utc).isoformat(),
            "providers": providers_out,
        }

    async def _emit_telemetry(self, event: Dict[str, Any]) -> None:
        now = event.get("created_at") or datetime.now(timezone.utc)
        self._stats["total_requests"] += 1
        self._stats["last_request_at"] = now
        self._stats["last_status"] = event.get("status")
        if event.get("status") == "success":
            self._stats["successful_requests"] += 1
            self._stats["last_provider"] = event.get("provider")
            if event.get("fallback_used"):
                self._stats["fallback_count"] += 1
        else:
            self._stats["failed_requests"] += 1

        any_timeout_in_event = False
        for att in event.get("attempts") or []:
            pname = str(att.get("provider") or "")
            pstat = self._stats["providers"].get(pname)
            if pstat is None:
                continue
            pstat["requests"] += 1
            if att.get("status") == "success":
                was_failing = int(pstat.get("consecutive_failures") or 0) > 0
                pstat["successes"] += 1
                pstat["consecutive_failures"] = 0
                pstat["total_latency_ms"] += int(event.get("latency_ms") or 0)
                pstat["last_latency_ms"] = int(event.get("latency_ms") or 0)
                pstat["last_success_at"] = now
                pstat["status"] = "healthy"
                if was_failing:
                    try:
                        from app.db import mongodb as _mongodb_mod

                        schedule_devops_log(
                            _mongodb_mod._db,
                            severity="SUCCESS",
                            module="ai_gateway",
                            event_code="AI_PROVIDER_RECOVERED",
                            message=f"AI provider '{pname}' recovered after prior failures.",
                            error_details={"provider": pname, "latency_ms": int(event.get("latency_ms") or 0)},
                        )
                    except Exception:
                        pass
            else:
                pstat["failures"] += 1
                pstat["consecutive_failures"] = int(pstat.get("consecutive_failures") or 0) + 1
                pstat["last_failure_at"] = now
                if att.get("reason"):
                    pstat["last_error"] = sanitize_ai_error(str(att["reason"]))
                if att.get("is_timeout"):
                    pstat["timeouts"] = int(pstat.get("timeouts") or 0) + 1
                    any_timeout_in_event = True
                pstat["status"] = "unavailable" if pstat["consecutive_failures"] >= 3 else "degraded"

        if any_timeout_in_event:
            self._stats["timeout_count"] = int(self._stats.get("timeout_count") or 0) + 1

        if self._event_sink is not None:
            try:
                await self._event_sink(event)
            except Exception as sink_exc:
                logger.debug("AI telemetry sink error (non-fatal): %s", sink_exc)

    async def _call_gemini(
        self,
        system_prompt: str,
        user_prompt: str,
        expect_json: bool = False,
    ) -> AIGatewayResult:
        api_key = settings.GEMINI_API_KEY
        if not _is_valid_key(api_key):
            raise RuntimeError("GEMINI_API_KEY is missing or placeholder.")

        t0 = time.perf_counter()
        model = "gemini-2.5-flash"
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            f"?key={api_key.strip()}"
        )

        generation_config: Dict[str, Any] = {"temperature": 0.2}
        if expect_json:
            generation_config["responseMimeType"] = "application/json"

        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": generation_config,
        }

        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code >= 400:
                raise RuntimeError(f"Gemini HTTP {resp.status_code}: {resp.text[:300]}")
            data = resp.json()

        candidates = data.get("candidates") or []
        if not candidates:
            raise RuntimeError("Gemini returned no candidates.")

        parts = candidates[0].get("content", {}).get("parts", [])
        text = "".join(p.get("text", "") for p in parts).strip()
        if not text:
            raise RuntimeError("Gemini returned empty text.")

        latency = int((time.perf_counter() - t0) * 1000)
        return AIGatewayResult(text=text, provider="gemini", model=model, latency_ms=latency)

    async def _call_groq(
        self,
        system_prompt: str,
        user_prompt: str,
        expect_json: bool = False,
    ) -> AIGatewayResult:
        api_key = settings.GROQ_API_KEY
        if not _is_valid_key(api_key):
            raise RuntimeError("GROQ_API_KEY is missing or placeholder.")

        t0 = time.perf_counter()
        model = "openai/gpt-oss-120b"
        url = "https://api.groq.com/openai/v1/chat/completions"

        payload: Dict[str, Any] = {
            "model": model,
            "temperature": 0.2,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        if expect_json:
            payload["response_format"] = {"type": "json_object"}

        headers = {
            "Authorization": f"Bearer {api_key.strip()}",
            "Content-Type": "application/json",
        }

        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(url, json=payload, headers=headers)
            if resp.status_code >= 400:
                raise RuntimeError(f"Groq HTTP {resp.status_code}: {resp.text[:300]}")
            data = resp.json()

        choices = data.get("choices") or []
        if not choices:
            raise RuntimeError("Groq returned no choices.")
        text = (choices[0].get("message", {}).get("content") or "").strip()
        if not text:
            raise RuntimeError("Groq returned empty text.")

        latency = int((time.perf_counter() - t0) * 1000)
        return AIGatewayResult(text=text, provider="groq", model=model, latency_ms=latency)

    async def _call_openrouter(
        self,
        system_prompt: str,
        user_prompt: str,
        expect_json: bool = False,
    ) -> AIGatewayResult:
        api_key = settings.OPENROUTER_API_KEY
        if not _is_valid_key(api_key):
            raise RuntimeError("OPENROUTER_API_KEY is missing or placeholder.")

        t0 = time.perf_counter()
        model = "openrouter/free"
        url = "https://openrouter.ai/api/v1/chat/completions"

        payload: Dict[str, Any] = {
            "model": model,
            "temperature": 0.2,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        if expect_json:
            payload["response_format"] = {"type": "json_object"}

        headers = {
            "Authorization": f"Bearer {api_key.strip()}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://bimba-ai.local",
            "X-Title": "BIMBA AI 2.0",
        }

        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(url, json=payload, headers=headers)
            if resp.status_code >= 400:
                raise RuntimeError(f"OpenRouter HTTP {resp.status_code}: {resp.text[:300]}")
            data = resp.json()

        choices = data.get("choices") or []
        if not choices:
            raise RuntimeError("OpenRouter returned no choices.")
        text = (choices[0].get("message", {}).get("content") or "").strip()
        if not text:
            raise RuntimeError("OpenRouter returned empty text.")

        latency = int((time.perf_counter() - t0) * 1000)
        return AIGatewayResult(text=text, provider="openrouter", model=model, latency_ms=latency)

    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        expect_json: bool = False,
    ) -> AIGatewayResult:
        """
        Execute completion through Gemini -> Groq -> OpenRouter fallback chain.
        Raises AIGatewayUnavailableError if every provider fails.
        """
        attempts: List[Dict[str, str]] = []
        provider_map = {
            "gemini": self._call_gemini,
            "groq": self._call_groq,
            "openrouter": self._call_openrouter,
        }
        order = self._runtime_config.get("provider_order") or ["gemini", "groq", "openrouter"]
        enabled = self._runtime_config.get("enabled_providers") or {}
        providers = [(name, provider_map[name]) for name in order if name in provider_map and enabled.get(name, True)]
        if not providers:
            raise AIGatewayUnavailableError(
                "No AI Gateway providers are currently enabled.",
                attempts=[],
            )

        for name, fn in providers:
            try:
                result = await fn(system_prompt, user_prompt, expect_json=expect_json)
                if expect_json:
                    # Ensure JSON parses cleanly before accepting provider output
                    extract_json_object(result.text)
                final_attempts = attempts + [{"provider": name, "status": "success"}]
                result.attempts = final_attempts
                fallback_used = len(attempts) > 0
                logger.info("AI Gateway succeeded via %s (%s ms)", name, result.latency_ms)
                await self._emit_telemetry({
                    "provider": name,
                    "model": result.model,
                    "status": "success",
                    "latency_ms": int(result.latency_ms),
                    "fallback_used": fallback_used,
                    "attempt_count": len(final_attempts),
                    "attempts": final_attempts,
                    "error_reason": None,
                    "expect_json": bool(expect_json),
                    "created_at": datetime.now(timezone.utc),
                })
                return result
            except Exception as exc:
                reason = sanitize_ai_error(str(exc))
                is_timeout = self._is_timeout_error(exc)
                attempts.append({
                    "provider": name,
                    "status": "failed",
                    "reason": reason,
                    "is_timeout": is_timeout,
                })
                logger.warning("AI Gateway provider '%s' failed: %s", name, reason)
                try:
                    from app.db import mongodb as _mongodb_mod

                    schedule_devops_log(
                        _mongodb_mod._db,
                        severity="WARNING",
                        module="ai_gateway",
                        event_code="AI_PROVIDER_FAILED",
                        message=f"AI provider '{name}' failed; attempting fallback if available.",
                        error_details={"provider": name, "reason": reason, "is_timeout": is_timeout},
                    )
                except Exception:
                    pass
                continue

        await self._emit_telemetry({
            "provider": None,
            "model": None,
            "status": "failed",
            "latency_ms": 0,
            "fallback_used": len(attempts) > 1,
            "attempt_count": len(attempts),
            "attempts": attempts,
            "error_reason": "All configured AI providers failed.",
            "expect_json": bool(expect_json),
            "created_at": datetime.now(timezone.utc),
        })
        try:
            from app.db import mongodb as _mongodb_mod

            schedule_devops_log(
                _mongodb_mod._db,
                severity="ERROR",
                module="ai_gateway",
                event_code="AI_GATEWAY_EXHAUSTED",
                message="All configured AI providers failed to respond.",
                error_details={
                    "attempt_count": len(attempts),
                    "providers_tried": [str(a.get("provider") or "") for a in attempts],
                },
            )
        except Exception:
            pass
        raise AIGatewayUnavailableError(
            "All AI Gateway providers (Gemini, Groq, OpenRouter) are unavailable or failed.",
            attempts=attempts,
        )

    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> tuple[Dict[str, Any], AIGatewayResult]:
        res = await self.generate(system_prompt, user_prompt, expect_json=True)
        parsed = extract_json_object(res.text)
        return parsed, res


# Shared singleton gateway instance
ai_gateway = AIGateway()
