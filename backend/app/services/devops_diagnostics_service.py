"""
app/services/devops_diagnostics_service.py
------------------------------------------
Automated Error Detection, Diagnostics & Safe Incident Recovery Service
backed by a single shared MongoDB collection: `db.devops_incidents`.

Covers:
  - Phase 8: Signature-based grouping of recurring backend errors, safe
    informational diagnostic recommendations, and strict sanitization.
  - Phase 12: Incident classification (SEV-1..SEV-4), correlation, bounded
    cooldown-protected low-risk recovery checks (MongoDB ping / AI gateway
    refresh only), recovery history, and manual-review indicators.

Safety guarantees:
  - Never modifies source code, restarts hosting services, alters environment
    variables, modifies non-monitoring DB records, or executes shell commands.
  - Strictly sanitizes all messages, stack traces, and error metadata.
  - Non-fatal and recursion-safe.
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
import math
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

logger = logging.getLogger(__name__)

MAX_SAFE_RECOVERY_ATTEMPTS = 3
RECOVERY_COOLDOWN_SECONDS = 300  # 5 min cooldown between automated recovery checks

# Normalize volatile IDs/numbers/timestamps so repeated identical errors group cleanly
_VOLATILE_PATTERNS = (
    (re.compile(r"\b[0-9a-f]{24}\b", re.IGNORECASE), "<oid>"),
    (re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.IGNORECASE), "<uuid>"),
    (re.compile(r"\b\d+(?:\.\d+)?\s*ms\b", re.IGNORECASE), "<ms>"),
    (re.compile(r"\b\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}[^\s]*"), "<ts>"),
    (re.compile(r"\b\d{4,}\b"), "<num>"),
)

_CATEGORY_RECOMMENDATIONS: Dict[str, Dict[str, Any]] = {
    "database_failure": {
        "recommendation": "Check MongoDB Atlas connectivity, network access list, and connection URI configuration.",
        "probable_cause": "Primary database connection failed or timed out.",
        "safe_auto_action": "db_ping",
        "manual_review_default": True,
    },
    "ai_provider_failure": {
        "recommendation": "Review AI provider configuration (Gemini, Groq, OpenRouter), quota limits, and fallback status.",
        "probable_cause": "One or more upstream AI providers returned an error or rate limit.",
        "safe_auto_action": "ai_status_refresh",
        "manual_review_default": False,
    },
    "resume_extraction": {
        "recommendation": "Inspect resume parsing logs and confirm uploaded file integrity (PDF/DOCX, <=10 MB).",
        "probable_cause": "Resume document extraction or validation failed for a submitted file.",
        "safe_auto_action": None,
        "manual_review_default": False,
    },
    "ats_processing": {
        "recommendation": "Inspect ATS processing pipeline inputs and verify AI gateway availability if AI-assisted scoring failed.",
        "probable_cause": "ATS analysis encountered an unexpected scoring or dependency error.",
        "safe_auto_action": None,
        "manual_review_default": False,
    },
    "job_api_failure": {
        "recommendation": "Verify external job API response, credentials configuration, and upstream rate limits.",
        "probable_cause": "External job data synchronization failed or timed out.",
        "safe_auto_action": None,
        "manual_review_default": False,
    },
    "authentication": {
        "recommendation": "Review recent failed login patterns, rate-limit events, and JWT configuration health.",
        "probable_cause": "Repeated authentication failures, forbidden requests, or rate limits triggered.",
        "safe_auto_action": None,
        "manual_review_default": True,
    },
    "request_timeout": {
        "recommendation": "Review request timeout thresholds and inspect slow downstream database or external API calls.",
        "probable_cause": "Backend request exceeded response latency or upstream timeout threshold.",
        "safe_auto_action": "refresh_metrics",
        "manual_review_default": False,
    },
    "backend_exception": {
        "recommendation": "Inspect sanitized error metadata by request ID and check service availability on Render.",
        "probable_cause": "Unhandled exception or HTTP 5xx error occurred in FastAPI.",
        "safe_auto_action": "db_ping",
        "manual_review_default": True,
    },
}

_ACTIONABLE_LOG_SEVERITIES = {"WARNING", "ERROR", "CRITICAL"}
_DIAGNOSTIC_WARNING_CODES = {
    "AI_PROVIDER_FAILED",
    "JOB_AUTO_SYNC_FAILED",
    "CLOUDINARY_UPLOAD_FAILED",
    "HTTP_SLOW_REQUEST",
    "HTTP_401",
    "HTTP_403",
    "HTTP_429",
    "AUTH_RATE_LIMITED",
    "AUTH_ACCOUNT_LOCKED",
    "RESUME_VALIDATION_FAILED",
    "RESUME_UPLOAD_VALIDATION_FAILED",
}


def _sanitize_text(val: Any, max_len: int = 400) -> str:
    from app.services.devops_logger import sanitize_log_text

    return sanitize_log_text(val, max_len)


def _normalize_message(message: str) -> str:
    cleaned = _sanitize_text(message, 240).lower()
    for pat, repl in _VOLATILE_PATTERNS:
        cleaned = pat.sub(repl, cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def classify_error_category(log_doc: Dict[str, Any]) -> Optional[str]:
    """Classify a structured log entry into a diagnostic category, or None if not actionable."""
    sev = str(log_doc.get("severity") or "INFO").upper()
    code = str(log_doc.get("event_code") or "").upper()
    module = str(log_doc.get("module") or "").lower()
    msg_l = str(log_doc.get("message") or "").lower()
    status_code = log_doc.get("status_code")

    if sev not in _ACTIONABLE_LOG_SEVERITIES:
        return None
    if sev == "WARNING" and code not in _DIAGNOSTIC_WARNING_CODES and "timeout" not in msg_l:
        return None

    if "DB_" in code or module == "mongodb" or "mongodb" in msg_l or "atlas" in msg_l:
        return "database_failure"
    if code in ("HTTP_SLOW_REQUEST",) or "timeout" in code or "timeout" in msg_l or "timed out" in msg_l or status_code in (408, 504):
        return "request_timeout"
    if code.startswith("AI_") or module == "ai_gateway" or "gemini" in msg_l or "groq" in msg_l or "openrouter" in msg_l:
        return "ai_provider_failure"
    if "ATS" in code or module == "ats":
        return "ats_processing"
    if code.startswith("RESUME_") or module == "resume_pipeline":
        return "resume_extraction"
    if code.startswith("JOB_") or module == "job_matching" or module == "cloudinary":
        return "job_api_failure"
    if code.startswith("AUTH_") or code in ("HTTP_401", "HTTP_403", "HTTP_429") or module == "auth":
        return "authentication"
    if sev in ("ERROR", "CRITICAL") or (isinstance(status_code, int) and status_code >= 500):
        return "backend_exception"
    return None


def compute_error_signature(category: str, service: str, event_code: str, message: str) -> str:
    """Deterministic normalized signature for grouping repeated identical errors."""
    norm = f"{category}|{service.lower()}|{event_code.upper()}|{_normalize_message(message)}"
    digest = hashlib.sha256(norm.encode("utf-8")).hexdigest()[:16]
    return f"sig_{digest}"


def _classify_priority(category: str, severity: str, occurrence_count: int) -> tuple[str, bool]:
    sev_u = str(severity or "WARNING").upper()
    meta = _CATEGORY_RECOMMENDATIONS.get(category, _CATEGORY_RECOMMENDATIONS["backend_exception"])
    if sev_u == "CRITICAL" or (category == "database_failure" and sev_u in ("ERROR", "CRITICAL")):
        return "SEV-1", True
    if sev_u == "ERROR" or occurrence_count >= 5:
        return "SEV-2", bool(meta["manual_review_default"] or sev_u == "ERROR")
    if sev_u == "WARNING" and occurrence_count >= 3:
        return "SEV-3", bool(meta["manual_review_default"])
    return "SEV-4", False


def _iso(v: Any) -> Optional[str]:
    if isinstance(v, datetime):
        return (v.astimezone(timezone.utc) if v.tzinfo else v.replace(tzinfo=timezone.utc)).isoformat()
    return str(v) if v else None


def _doc_to_dict(doc: Dict[str, Any]) -> Dict[str, Any]:
    attempts_out = []
    for att in (doc.get("recovery_attempts") or [])[-10:]:
        attempts_out.append({
            "timestamp": _iso(att.get("timestamp")) or "",
            "action": str(att.get("action") or "check"),
            "outcome": str(att.get("outcome") or "unknown"),
            "message": _sanitize_text(att.get("message") or "", 240),
            "attempts_used": int(att.get("attempts_used") or 1),
        })
    return {
        "incident_id": str(doc.get("incident_id") or doc.get("id") or ""),
        "signature": str(doc.get("signature") or ""),
        "category": str(doc.get("category") or "backend_exception"),
        "service": str(doc.get("service") or "backend"),
        "event_code": str(doc.get("event_code") or "ERROR"),
        "severity": str(doc.get("severity") or "WARNING").upper(),
        "priority": str(doc.get("priority") or "SEV-3"),
        "status": str(doc.get("status") or "active"),
        "occurrence_count": max(1, int(doc.get("occurrence_count") or 1)),
        "first_seen_at": _iso(doc.get("first_seen_at")) or "",
        "last_seen_at": _iso(doc.get("last_seen_at")) or "",
        "resolved_at": _iso(doc.get("resolved_at")),
        "sanitized_message": _sanitize_text(doc.get("sanitized_message") or "", 400),
        "probable_cause": _sanitize_text(doc.get("probable_cause") or "", 260),
        "diagnostic_recommendation": _sanitize_text(doc.get("diagnostic_recommendation") or "", 300),
        "suggested_action": _sanitize_text(doc.get("suggested_action") or doc.get("diagnostic_recommendation") or "", 300),
        "manual_review_required": bool(doc.get("manual_review_required", False)),
        "safe_auto_action": doc.get("safe_auto_action"),
        "recovery_attempt_count": int(doc.get("recovery_attempt_count") or 0),
        "last_recovery_outcome": doc.get("last_recovery_outcome"),
        "last_recovery_at": _iso(doc.get("last_recovery_at")),
        "recovery_attempts": attempts_out,
        "related_request_ids": [str(r)[:64] for r in (doc.get("related_request_ids") or [])[-5:]],
    }


async def record_diagnostic_from_log(
    db: Optional[AsyncIOMotorDatabase],
    log_doc: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """Group and persist an actionable error log into `db.devops_incidents`."""
    if db is None:
        return None
    col = getattr(db, "devops_incidents", None)
    if col is None:
        return None

    category = classify_error_category(log_doc)
    if not category:
        return None

    service = str(log_doc.get("module") or "backend").strip().lower() or "backend"
    event_code = str(log_doc.get("event_code") or "EVENT").strip().upper()
    sev = str(log_doc.get("severity") or "WARNING").upper()
    safe_msg = _sanitize_text(log_doc.get("message") or f"{service}: {event_code}", 400)
    req_id = _sanitize_text(log_doc.get("request_id") or "", 64)
    signature = compute_error_signature(category, service, event_code, safe_msg)
    meta = _CATEGORY_RECOMMENDATIONS.get(category, _CATEGORY_RECOMMENDATIONS["backend_exception"])
    now = log_doc.get("timestamp")
    if not isinstance(now, datetime):
        now = datetime.now(timezone.utc)
    elif now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)

    try:
        existing = await col.find_one({"signature": signature, "status": "active"})
        if existing:
            occ = int(existing.get("occurrence_count") or 1) + 1
            priority, manual_req = _classify_priority(category, sev, occ)
            req_ids = list(existing.get("related_request_ids") or [])
            if req_id and req_id not in req_ids:
                req_ids = (req_ids + [req_id])[-5:]
            updates = {
                "last_seen_at": now,
                "occurrence_count": occ,
                "severity": "CRITICAL" if "CRITICAL" in (sev, str(existing.get("severity"))) else "ERROR" if "ERROR" in (sev, str(existing.get("severity"))) else sev,
                "priority": priority,
                "manual_review_required": bool(existing.get("manual_review_required") or manual_req),
                "sanitized_message": safe_msg,
                "related_request_ids": req_ids,
            }
            await col.update_one({"incident_id": existing["incident_id"]}, {"$set": updates})
            return {**existing, **updates}

        priority, manual_req = _classify_priority(category, sev, 1)
        doc = {
            "incident_id": f"inc_{uuid.uuid4().hex[:14]}",
            "signature": signature,
            "category": category,
            "service": service,
            "event_code": event_code,
            "severity": sev,
            "priority": priority,
            "status": "active",
            "occurrence_count": 1,
            "first_seen_at": now,
            "last_seen_at": now,
            "resolved_at": None,
            "sanitized_message": safe_msg,
            "probable_cause": meta["probable_cause"],
            "diagnostic_recommendation": meta["recommendation"],
            "suggested_action": meta["recommendation"],
            "manual_review_required": manual_req,
            "safe_auto_action": meta["safe_auto_action"],
            "recovery_attempt_count": 0,
            "last_recovery_outcome": None,
            "last_recovery_at": None,
            "recovery_attempts": [],
            "related_request_ids": [req_id] if req_id else [],
        }
        await col.insert_one(dict(doc))
        return doc
    except Exception as exc:
        logger.debug("record_diagnostic_from_log skipped (non-fatal): %s", type(exc).__name__)
        return None


async def list_diagnostics_and_incidents(
    db: AsyncIOMotorDatabase,
    *,
    category: str = "all",
    severity: str = "all",
    status_filter: str = "all",
    priority: str = "all",
    search: str = "",
    page: int = 1,
    page_size: int = 20,
) -> Dict[str, Any]:
    """List grouped diagnostics / incidents with summary counters and filtering."""
    col = getattr(db, "devops_incidents", None)
    if col is None:
        return {
            "items": [],
            "total": 0,
            "page": page,
            "page_size": page_size,
            "total_pages": 1,
            "summary": {
                "open_count": 0,
                "resolved_count": 0,
                "manual_review_count": 0,
                "sev1_count": 0,
                "categories": {},
            },
        }

    docs: List[Dict[str, Any]] = []
    async for d in col.find({}):
        docs.append(d)

    cat_counts: Dict[str, int] = {}
    open_count = 0
    resolved_count = 0
    manual_review_count = 0
    sev1_count = 0
    for d in docs:
        st = str(d.get("status") or "active").lower()
        cat = str(d.get("category") or "backend_exception")
        cat_counts[cat] = cat_counts.get(cat, 0) + 1
        if st == "resolved":
            resolved_count += 1
        else:
            open_count += 1
            if d.get("manual_review_required"):
                manual_review_count += 1
            if str(d.get("priority") or "") == "SEV-1":
                sev1_count += 1

    cat_l = (category or "all").strip().lower()
    sev_u = (severity or "all").strip().upper()
    st_l = (status_filter or "all").strip().lower()
    pri_u = (priority or "all").strip().upper()
    search_l = (search or "").strip().lower()

    filtered: List[Dict[str, Any]] = []
    for d in docs:
        if cat_l != "all" and str(d.get("category") or "").lower() != cat_l:
            continue
        if sev_u != "ALL" and str(d.get("severity") or "").upper() != sev_u:
            continue
        if st_l != "all":
            doc_st = str(d.get("status") or "active").lower()
            if st_l == "open" and doc_st == "resolved":
                continue
            elif st_l != "open" and doc_st != st_l:
                continue
        if pri_u != "ALL" and str(d.get("priority") or "").upper() != pri_u:
            continue
        if search_l:
            hay = " ".join([
                str(d.get("incident_id") or ""),
                str(d.get("category") or ""),
                str(d.get("service") or ""),
                str(d.get("event_code") or ""),
                str(d.get("sanitized_message") or ""),
                str(d.get("diagnostic_recommendation") or ""),
            ]).lower()
            if search_l not in hay:
                continue
        filtered.append(d)

    filtered.sort(
        key=lambda d: d.get("last_seen_at") if isinstance(d.get("last_seen_at"), datetime) else datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )
    total = len(filtered)
    total_pages = max(1, math.ceil(total / page_size)) if total else 1
    start = (page - 1) * page_size
    page_docs = filtered[start : start + page_size]

    return {
        "items": [_doc_to_dict(d) for d in page_docs],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "summary": {
            "open_count": open_count,
            "resolved_count": resolved_count,
            "manual_review_count": manual_review_count,
            "sev1_count": sev1_count,
            "categories": cat_counts,
        },
    }


async def resolve_incident(db: AsyncIOMotorDatabase, incident_id: str, *, note: str = "") -> Dict[str, Any]:
    col = getattr(db, "devops_incidents", None)
    if col is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")
    doc = await col.find_one({"incident_id": str(incident_id).strip()})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")
    now = datetime.now(timezone.utc)
    attempts = list(doc.get("recovery_attempts") or [])
    attempts.append({
        "timestamp": now,
        "action": "manual_resolve",
        "outcome": "resolved",
        "message": _sanitize_text(note or "Marked resolved after administrator review.", 240),
        "attempts_used": int(doc.get("recovery_attempt_count") or 0),
    })
    updates = {
        "status": "resolved",
        "resolved_at": now,
        "last_recovery_outcome": "resolved",
        "last_recovery_at": now,
        "recovery_attempts": attempts[-10:],
    }
    await col.update_one({"incident_id": doc["incident_id"]}, {"$set": updates})
    return _doc_to_dict({**doc, **updates})


async def run_safe_recovery_check(
    db: AsyncIOMotorDatabase,
    incident_id: str,
    *,
    force_bypass_cooldown: bool = False,
) -> Dict[str, Any]:
    """
    Execute a strictly bounded, low-risk application-level recovery check.
    Permitted actions ONLY:
      - `db_ping`: Bounded MongoDB ping retry with short backoff.
      - `ai_status_refresh`: Inspect AI gateway monitoring snapshot for recovery.
      - `refresh_metrics`: Refresh runtime health telemetry snapshot.
    Never restarts hosting services, alters env/code, or modifies user records.
    """
    col = getattr(db, "devops_incidents", None)
    if col is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")
    doc = await col.find_one({"incident_id": str(incident_id).strip()})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")
    if str(doc.get("status") or "") == "resolved":
        return {"incident": _doc_to_dict(doc), "executed": False, "outcome": "already_resolved", "message": "Incident is already resolved."}

    now = datetime.now(timezone.utc)
    attempts_count = int(doc.get("recovery_attempt_count") or 0)
    last_recovery = doc.get("last_recovery_at")
    if isinstance(last_recovery, datetime):
        lr_utc = last_recovery.astimezone(timezone.utc) if last_recovery.tzinfo else last_recovery.replace(tzinfo=timezone.utc)
        elapsed = (now - lr_utc).total_seconds()
        if not force_bypass_cooldown and elapsed < RECOVERY_COOLDOWN_SECONDS:
            wait_s = int(RECOVERY_COOLDOWN_SECONDS - elapsed)
            return {
                "incident": _doc_to_dict(doc),
                "executed": False,
                "outcome": "cooldown_active",
                "message": f"Cooldown active ({wait_s}s remaining). Repeated automated checks are blocked.",
            }

    if attempts_count >= MAX_SAFE_RECOVERY_ATTEMPTS:
        return {
            "incident": _doc_to_dict(doc),
            "executed": False,
            "outcome": "retry_limit_reached",
            "message": f"Maximum safe retry limit ({MAX_SAFE_RECOVERY_ATTEMPTS}) reached. Administrator review required.",
        }

    action = doc.get("safe_auto_action")
    if not action:
        return {
            "incident": _doc_to_dict(doc),
            "executed": False,
            "outcome": "manual_review_required",
            "message": "No automated recovery action is permitted for this incident category.",
        }

    recovered = False
    outcome_msg = ""
    if action == "db_ping":
        last_err = ""
        for attempt_idx in range(1, 3):
            try:
                await db.command("ping")
                recovered = True
                outcome_msg = f"MongoDB ping succeeded on check {attempt_idx}."
                break
            except Exception as exc:
                last_err = type(exc).__name__
                await asyncio.sleep(min(0.05 * (2 ** (attempt_idx - 1)), 0.2))
        if not recovered:
            outcome_msg = f"MongoDB ping remained unreachable ({last_err}). Manual connectivity check required."
    elif action == "ai_status_refresh":
        from app.services.ai_service import ai_gateway

        snap = ai_gateway.get_provider_monitoring_snapshot()
        if snap["status"] == "healthy":
            recovered = True
            outcome_msg = f"AI Gateway status confirmed healthy ({', '.join(snap['fallback_chain'])})."
        else:
            outcome_msg = f"AI Gateway status is '{snap['status']}'. Fallback chain active; review provider keys/quotas."
    elif action == "refresh_metrics":
        from app.core.observability import metrics_collector

        summary = metrics_collector.error_summary()
        if summary.get("alert_level") == "ok":
            recovered = True
            outcome_msg = "Runtime metrics returned to normal latency/error thresholds."
        else:
            outcome_msg = f"Runtime alert level remains '{summary.get('alert_level')}'."

    new_attempts_count = attempts_count + 1
    history = list(doc.get("recovery_attempts") or [])
    outcome = "recovered" if recovered else "manual_review_required" if new_attempts_count >= MAX_SAFE_RECOVERY_ATTEMPTS else "still_degraded"
    history.append({
        "timestamp": now,
        "action": action,
        "outcome": outcome,
        "message": _sanitize_text(outcome_msg, 240),
        "attempts_used": new_attempts_count,
    })

    updates: Dict[str, Any] = {
        "recovery_attempt_count": new_attempts_count,
        "last_recovery_outcome": outcome,
        "last_recovery_at": now,
        "recovery_attempts": history[-10:],
    }
    if recovered:
        updates["status"] = "resolved"
        updates["resolved_at"] = now
        try:
            from app.services.devops_alerts_service import record_service_recovery

            await record_service_recovery(
                db,
                service=str(doc.get("service") or "backend"),
                message=outcome_msg,
            )
        except Exception:
            pass
    elif new_attempts_count >= MAX_SAFE_RECOVERY_ATTEMPTS:
        updates["manual_review_required"] = True

    await col.update_one({"incident_id": doc["incident_id"]}, {"$set": updates})
    return {
        "incident": _doc_to_dict({**doc, **updates}),
        "executed": True,
        "outcome": outcome,
        "message": outcome_msg,
    }
