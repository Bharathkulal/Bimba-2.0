"""
app/services/devops_logger.py
-----------------------------
Structured, sanitized, non-fatal DevOps application logging service persisted
to MongoDB `db.devops_logs` (Phase 2 – DevOps Command Center).

Security & reliability guarantees:
  - Strictly redacts credentials, URIs, JWTs, API keys, emails, and auth strings.
  - Never logs request bodies, resumes, cookies, Authorization headers, or passwords.
  - Never raises to callers — logging failures cannot break user requests.
  - Guards against recursive logging via contextvars.
  - Non-blocking helper `schedule_devops_log` keeps request latency unaffected.
"""
from __future__ import annotations

import asyncio
import contextvars
import logging
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import settings
from app.core.observability import redact_sensitive

logger = logging.getLogger(__name__)

VALID_SEVERITIES = ("INFO", "SUCCESS", "WARNING", "ERROR", "CRITICAL")

_REQUEST_ID_CTX: contextvars.ContextVar[str] = contextvars.ContextVar(
    "devops_request_id", default=""
)
_IN_DEVOPS_LOG_CTX: contextvars.ContextVar[bool] = contextvars.ContextVar(
    "in_devops_log", default=False
)

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{6,}\b")
_REDACTED_KEY_SUBSTRINGS = (
    "password",
    "passwd",
    "pwd",
    "secret",
    "token",
    "api_key",
    "apikey",
    "authorization",
    "cookie",
    "set-cookie",
    "resume_text",
    "raw_text",
    "original_text",
    "file_bytes",
    "email",
    "phone",
    "body",
)

# Keep strong references to background tasks so they are not garbage-collected mid-flight.
_BACKGROUND_TASKS: set[asyncio.Task[Any]] = set()


def set_current_request_id(request_id: str) -> contextvars.Token[str]:
    return _REQUEST_ID_CTX.set(str(request_id or ""))


def reset_current_request_id(token: contextvars.Token[str]) -> None:
    try:
        _REQUEST_ID_CTX.reset(token)
    except Exception:
        pass


def get_current_request_id() -> str:
    return _REQUEST_ID_CTX.get() or ""


def sanitize_log_text(text: Any, max_len: int = 500) -> str:
    """Redact secrets, tokens, connection URIs, JWTs, and emails from log text."""
    if text is None:
        return ""
    cleaned = redact_sensitive(str(text).strip())
    cleaned = _JWT_RE.sub("[REDACTED_JWT]", cleaned)
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    return cleaned[:max_len]


def sanitize_error_details(details: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Strip sensitive keys and bound nested error detail values."""
    if not details or not isinstance(details, dict):
        return None
    out: Dict[str, Any] = {}
    for key, val in list(details.items())[:20]:
        lk = str(key or "").strip().lower()
        if any(sub in lk for sub in _REDACTED_KEY_SUBSTRINGS):
            out[str(key)] = "[REDACTED]"
            continue
        if isinstance(val, dict):
            nested = sanitize_error_details(val)
            if nested is not None:
                out[str(key)] = nested
        elif isinstance(val, (int, float, bool)) or val is None:
            out[str(key)] = val
        elif isinstance(val, list):
            out[str(key)] = [sanitize_log_text(item, 160) for item in val[:10]]
        else:
            out[str(key)] = sanitize_log_text(val, 240)
    return out or None


def normalize_severity(severity: str) -> str:
    upper = str(severity or "INFO").strip().upper()
    if upper in VALID_SEVERITIES:
        return upper
    if upper == "WARN":
        return "WARNING"
    if upper == "FATAL":
        return "CRITICAL"
    return "INFO"


def build_devops_log_doc(
    *,
    severity: str,
    module: str,
    event_code: str,
    message: str,
    request_id: Optional[str] = None,
    http_method: Optional[str] = None,
    route: Optional[str] = None,
    status_code: Optional[int] = None,
    duration_ms: Optional[float] = None,
    error_details: Optional[Dict[str, Any]] = None,
    incident_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Build a sanitized structured document matching the `devops_logs` schema."""
    clean_route: Optional[str] = None
    if route:
        # Strip query parameters to avoid persisting tokens or PII in URLs
        clean_route = sanitize_log_text(str(route).split("?", 1)[0], 200)

    clean_req_id = sanitize_log_text(request_id or get_current_request_id(), 64) or uuid.uuid4().hex[:16]

    return {
        "log_id": f"log_{uuid.uuid4().hex[:16]}",
        "timestamp": datetime.now(timezone.utc),
        "severity": normalize_severity(severity),
        "module": re.sub(r"[^a-z0-9_\-]", "_", str(module or "system").strip().lower())[:60] or "system",
        "event_code": re.sub(r"[^A-Z0-9_\-]", "_", str(event_code or "EVENT").strip().upper())[:80] or "EVENT",
        "message": sanitize_log_text(message, 500),
        "request_id": clean_req_id,
        "http_method": str(http_method).upper()[:12] if http_method else None,
        "route": clean_route,
        "status_code": int(status_code) if status_code is not None else None,
        "duration_ms": round(float(duration_ms), 2) if duration_ms is not None else None,
        "environment": str(getattr(settings, "ENVIRONMENT", "production") or "production").lower(),
        "error_details": sanitize_error_details(error_details),
        "incident_id": sanitize_log_text(incident_id, 64) if incident_id else None,
    }


async def log_devops_event(
    db: Optional[AsyncIOMotorDatabase],
    *,
    severity: str,
    module: str,
    event_code: str,
    message: str,
    request_id: Optional[str] = None,
    http_method: Optional[str] = None,
    route: Optional[str] = None,
    status_code: Optional[int] = None,
    duration_ms: Optional[float] = None,
    error_details: Optional[Dict[str, Any]] = None,
    incident_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Persist a single sanitized DevOps log entry to `db.devops_logs`.
    Returns the document dict on success, or None if skipped / failed.
    Never raises and prevents recursive logging.
    """
    if _IN_DEVOPS_LOG_CTX.get():
        return None
    if db is None:
        return None
    col = getattr(db, "devops_logs", None)
    if col is None:
        return None

    token = _IN_DEVOPS_LOG_CTX.set(True)
    try:
        doc = build_devops_log_doc(
            severity=severity,
            module=module,
            event_code=event_code,
            message=message,
            request_id=request_id,
            http_method=http_method,
            route=route,
            status_code=status_code,
            duration_ms=duration_ms,
            error_details=error_details,
            incident_id=incident_id,
        )
        await col.insert_one(dict(doc))
        try:
            from app.services.devops_alerts_service import maybe_trigger_alert_from_log

            await maybe_trigger_alert_from_log(db, doc)
        except Exception:
            pass
        try:
            from app.services.devops_diagnostics_service import record_diagnostic_from_log

            await record_diagnostic_from_log(db, doc)
        except Exception:
            pass
        return doc
    except Exception as exc:
        logger.debug("devops_logs write skipped (non-fatal): %s", type(exc).__name__)
        return None
    finally:
        try:
            _IN_DEVOPS_LOG_CTX.reset(token)
        except Exception:
            pass


def _on_task_done(task: asyncio.Task[Any]) -> None:
    _BACKGROUND_TASKS.discard(task)
    try:
        task.exception()
    except (asyncio.CancelledError, Exception):
        pass


def schedule_devops_log(
    db: Optional[AsyncIOMotorDatabase],
    **kwargs: Any,
) -> None:
    """Fire-and-forget wrapper so logging never blocks or breaks the main request."""
    if db is None or _IN_DEVOPS_LOG_CTX.get():
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    # Capture request ID eagerly before task scheduling
    if "request_id" not in kwargs or not kwargs.get("request_id"):
        kwargs["request_id"] = get_current_request_id() or uuid.uuid4().hex[:16]
    try:
        task = loop.create_task(log_devops_event(db, **kwargs))
        _BACKGROUND_TASKS.add(task)
        task.add_done_callback(_on_task_done)
    except Exception:
        pass
