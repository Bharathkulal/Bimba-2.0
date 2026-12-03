"""
app/services/ai_service.py
--------------------------
Multi-provider AI Gateway for BIMBA AI 2.0.
Strict provider fallback chain:
    1. Google Gemini (gemini-2.0-flash)
    2. Groq LPU (llama-3.3-70b-versatile)
    3. OpenRouter Gateway (google/gemini-2.0-flash-001 / meta-llama/llama-3.3-70b-instruct)

Handles missing/placeholder keys, timeouts, rate limits, and malformed JSON gracefully.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import httpx
from app.core.config import settings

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


class AIGateway:
    """Orchestrates LLM calls across Gemini -> Groq -> OpenRouter."""

    def __init__(self, timeout_seconds: float = 30.0):
        self.timeout = timeout_seconds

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
        model = "gemini-2.0-flash"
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
        model = "llama-3.3-70b-versatile"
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
        model = "meta-llama/llama-3.3-70b-instruct:free"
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
        providers = [
            ("gemini", self._call_gemini),
            ("groq", self._call_groq),
            ("openrouter", self._call_openrouter),
        ]

        for name, fn in providers:
            try:
                result = await fn(system_prompt, user_prompt, expect_json=expect_json)
                if expect_json:
                    # Ensure JSON parses cleanly before accepting provider output
                    extract_json_object(result.text)
                result.attempts = attempts + [{"provider": name, "status": "success"}]
                logger.info("AI Gateway succeeded via %s (%s ms)", name, result.latency_ms)
                return result
            except Exception as exc:
                reason = str(exc)
                attempts.append({"provider": name, "status": "failed", "reason": reason})
                logger.warning("AI Gateway provider '%s' failed: %s", name, reason)
                continue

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
