"""
app/core/observability.py
-------------------------
Zero-dependency structured logging, secret redaction, request-ID correlation,
and bounded in-memory request/error/latency metrics for Bimba AI 2.0.
"""
from __future__ import annotations

import json
import logging
import re
import threading
import time
import uuid
from collections import deque
from datetime import datetime, timezone
from typing import Any, Deque, Dict, List

# Regexes to redact accidental secrets/credentials before anything hits logs
_REDACTION_PATTERNS: List[tuple[re.Pattern[str], str]] = [
    (re.compile(r"mongodb(?:\+srv)?://[^\s'\"`]+", re.IGNORECASE), "mongodb://[REDACTED]"),
    (re.compile(r"(Bearer\s+)[A-Za-z0-9._\-]+", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"((?:password|passwd|pwd|secret|token|api_?key)\s*[=:]\s*['\"]?)([^\s'\",;&}]+)", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"\bAIza[0-9A-Za-z_\-]{20,}\b"), "[REDACTED_API_KEY]"),
    (re.compile(r"\bgsk_[0-9A-Za-z]{16,}\b"), "[REDACTED_API_KEY]"),
    (re.compile(r"\bsk-(?:or-v1-)?[0-9A-Za-z_\-]{16,}\b"), "[REDACTED_API_KEY]"),
]

_SAFE_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._\-]{4,64}$")
_SUSPICIOUS_PATH_RE = re.compile(
    r"(\.\./|%2e%2e|<script|union[\s+]+select|select[\s+]+.*from|/\.env|wp-admin|wp-login|/\.git)",
    re.IGNORECASE,
)


def redact_sensitive(text: str) -> str:
    """Strip credentials, connection URIs, Bearer JWTs, and API keys from log text."""
    if not text:
        return ""
    sanitized = str(text)
    for pattern, replacement in _REDACTION_PATTERNS:
        sanitized = pattern.sub(replacement, sanitized)
    return sanitized


def sanitize_request_id(candidate: str | None) -> str:
    """Accept safe client X-Request-ID or generate a compact correlation ID."""
    if candidate:
        cleaned = candidate.strip()
        if _SAFE_REQUEST_ID_RE.match(cleaned):
            return cleaned
    return uuid.uuid4().hex[:16]


class JsonLogFormatter(logging.Formatter):
    """Single-line structured JSON log formatter with automatic secret redaction."""

    def format(self, record: logging.LogRecord) -> str:
        payload: Dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_sensitive(record.getMessage()),
        }
        for field in ("request_id", "method", "path", "status_code", "duration_ms", "event", "error_type"):
            val = getattr(record, field, None)
            if val is not None:
                payload[field] = val
        if record.exc_info:
            payload["exception"] = redact_sensitive(self.formatException(record.exc_info))
        return json.dumps(payload, ensure_ascii=False)


def configure_structured_logging(level_name: str = "INFO", use_json: bool = True) -> None:
    """Configure root logger once with either JSON (production) or readable console logs."""
    root = logging.getLogger()
    level = getattr(logging, str(level_name or "INFO").upper(), logging.INFO)
    root.setLevel(level)

    formatter: logging.Formatter
    if use_json:
        formatter = JsonLogFormatter()
    else:
        formatter = logging.Formatter("%(asctime)s | %(levelname)-7s | %(name)s | %(message)s")

    if not root.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(formatter)
        root.addHandler(handler)
    else:
        for handler in root.handlers:
            handler.setFormatter(formatter)


class MetricsCollector:
    """Thread-safe bounded in-memory request/latency/error tracker."""

    SLOW_REQUEST_THRESHOLD_MS = 2000.0
    MAX_LATENCY_SAMPLES = 500
    MAX_RECENT_ERRORS = 25
    MAX_ROUTES = 60

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.started_at = datetime.now(timezone.utc).isoformat()
        self._started_monotonic = time.monotonic()
        self.total_requests = 0
        self.status_2xx = 0
        self.status_4xx = 0
        self.status_5xx = 0
        self.slow_requests = 0
        self.timeout_count = 0
        self.security_event_count = 0
        self.max_latency_ms = 0.0
        self._latencies: Deque[float] = deque(maxlen=self.MAX_LATENCY_SAMPLES)
        self._recent_errors: Deque[Dict[str, Any]] = deque(maxlen=self.MAX_RECENT_ERRORS)
        self._recent_security_events: Deque[Dict[str, Any]] = deque(maxlen=self.MAX_RECENT_ERRORS)
        self._routes: Dict[str, Dict[str, Any]] = {}

    @property
    def uptime_seconds(self) -> float:
        return round(max(0.0, time.monotonic() - self._started_monotonic), 1)

    def _alert_level(self, total: int, err_5xx: int, error_rate_pct: float) -> str:
        if err_5xx >= 5 and error_rate_pct >= 10.0:
            return "critical"
        if err_5xx >= 3 or (total >= 10 and error_rate_pct >= 5.0):
            return "warning"
        return "ok"

    def record_request(self, method: str, path: str, status_code: int, duration_ms: float, request_id: str) -> None:
        # Ignore high-frequency zero-logic liveness probes from skewing latency/error stats
        if path in ("/health/live", "/api/v1/health/live"):
            return

        with self._lock:
            self.total_requests += 1
            self._latencies.append(duration_ms)
            if duration_ms > self.max_latency_ms:
                self.max_latency_ms = duration_ms
            if duration_ms >= self.SLOW_REQUEST_THRESHOLD_MS:
                self.slow_requests += 1
            if status_code in (408, 504):
                self.timeout_count += 1

            clean_path = redact_sensitive(str(path or "").split("?", 1)[0])[:180]
            sec_event_type = None
            if status_code == 401:
                sec_event_type = "unauthorized_access"
            elif status_code == 403:
                sec_event_type = "forbidden_access"
            elif status_code == 429:
                sec_event_type = "rate_limited"
            elif _SUSPICIOUS_PATH_RE.search(str(path or "")):
                sec_event_type = "suspicious_request_pattern"

            if sec_event_type:
                self.security_event_count += 1
                self._recent_security_events.appendleft({
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "request_id": request_id,
                    "event_type": sec_event_type,
                    "method": method,
                    "path": clean_path,
                    "status_code": status_code,
                    "duration_ms": duration_ms,
                })

            if 200 <= status_code < 400:
                self.status_2xx += 1
            elif 400 <= status_code < 500:
                self.status_4xx += 1
            elif status_code >= 500:
                self.status_5xx += 1
                self._recent_errors.appendleft({
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "request_id": request_id,
                    "method": method,
                    "path": clean_path,
                    "status_code": status_code,
                    "duration_ms": duration_ms,
                    "error_type": f"HTTP_{status_code}",
                })

            key = f"{method} {clean_path}"
            if key in self._routes:
                entry = self._routes[key]
                entry["count"] += 1
                entry["total_ms"] += duration_ms
                entry["max_ms"] = max(entry["max_ms"], duration_ms)
                if status_code >= 500:
                    entry["errors_5xx"] += 1
            elif len(self._routes) < self.MAX_ROUTES:
                self._routes[key] = {
                    "count": 1,
                    "total_ms": duration_ms,
                    "max_ms": duration_ms,
                    "errors_5xx": 1 if status_code >= 500 else 0,
                }

    def record_exception(self, method: str, path: str, exc: Exception, request_id: str) -> None:
        with self._lock:
            clean_path = redact_sensitive(str(path or "").split("?", 1)[0])[:180]
            err_type = type(exc).__name__
            if "timeout" in err_type.lower():
                self.timeout_count += 1
            self._recent_errors.appendleft({
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "request_id": request_id,
                "method": method,
                "path": clean_path,
                "status_code": 500,
                "error_type": err_type,
            })

    def error_summary(self) -> Dict[str, Any]:
        with self._lock:
            rate = round((self.status_5xx / self.total_requests) * 100.0, 2) if self.total_requests else 0.0
            return {
                "total_5xx": self.status_5xx,
                "error_rate_pct": rate,
                "alert_level": self._alert_level(self.total_requests, self.status_5xx, rate),
            }

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            samples = sorted(self._latencies)
            n = len(samples)
            avg_ms = round(sum(samples) / n, 2) if n else 0.0
            p95_idx = min(n - 1, int(round(0.95 * (n - 1)))) if n else 0
            p95_ms = round(samples[p95_idx], 2) if n else 0.0
            error_rate_pct = round((self.status_5xx / self.total_requests) * 100.0, 2) if self.total_requests else 0.0

            top_routes = sorted(
                [
                    {
                        "route": route,
                        "count": data["count"],
                        "avg_ms": round(data["total_ms"] / data["count"], 2),
                        "max_ms": round(data["max_ms"], 2),
                        "errors_5xx": data["errors_5xx"],
                    }
                    for route, data in self._routes.items()
                ],
                key=lambda item: item["count"],
                reverse=True,
            )[:15]

            return {
                "started_at": self.started_at,
                "uptime_seconds": self.uptime_seconds,
                "total_requests": self.total_requests,
                "status_counts": {
                    "2xx_3xx": self.status_2xx,
                    "4xx": self.status_4xx,
                    "5xx": self.status_5xx,
                },
                "error_rate_pct": error_rate_pct,
                "timeout_count": self.timeout_count,
                "alert_level": self._alert_level(self.total_requests, self.status_5xx, error_rate_pct),
                "latency_ms": {
                    "avg": avg_ms,
                    "p95": p95_ms,
                    "max": round(self.max_latency_ms, 2),
                    "slow_threshold_ms": self.SLOW_REQUEST_THRESHOLD_MS,
                    "slow_requests": self.slow_requests,
                    "sample_count": n,
                },
                "security_summary": {
                    "total_events": self.security_event_count,
                    "recent_events": list(self._recent_security_events),
                },
                "top_routes": top_routes,
                "recent_errors": list(self._recent_errors),
            }


metrics_collector = MetricsCollector()
