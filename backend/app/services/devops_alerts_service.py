"""
app/services/devops_alerts_service.py
-------------------------------------
Automated DevOps Alert Engine & query service backed by `db.devops_alerts` (Phase 4).

Design guarantees:
  - Generates alerts strictly from real backend log events and health status transitions.
  - Deduplicates active alerts by `(service, event_code)` with cooldown anti-flooding.
  - Supports `INFO`, `WARNING`, `ERROR`, `CRITICAL`, and `RECOVERED` severities.
  - Sanitizes all titles and messages (no secrets, URIs, tokens, emails, or passwords).
  - Non-fatal and recursion-safe — alert errors never break main application requests.
"""
from __future__ import annotations

import logging
import math
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.schemas.admin_devops import (
    DevOpsAlertItem,
    DevOpsAlertsListResponse,
    DevOpsAlertsUnreadResponse,
)

logger = logging.getLogger(__name__)

ALERT_SEVERITIES = ("INFO", "WARNING", "ERROR", "CRITICAL", "RECOVERED")
ALERT_COOLDOWN_SECONDS = 300  # 5 minutes before re-notifying same active alert

# Warning event codes worth surfacing as real operational alerts
_ACTIONABLE_WARNING_CODES = {
    "AI_PROVIDER_FAILED",
    "JOB_AUTO_SYNC_FAILED",
    "CLOUDINARY_UPLOAD_FAILED",
    "HTTP_SLOW_REQUEST",
    "AUTH_RATE_LIMITED",
    "AUTH_ACCOUNT_LOCKED",
    "RESUME_VALIDATION_FAILED",
    "RESUME_UPLOAD_VALIDATION_FAILED",
}

# Event codes that signal a service recovered from a prior failure
_RECOVERY_EVENT_CODES = {
    "SERVICE_RECOVERED": None,
    "DB_RECOVERED": "mongodb",
    "AI_PROVIDER_RECOVERED": "ai_gateway",
    "RESUME_EXTRACTED": "resume_pipeline",
}

_MODULE_TO_SERVICE = {
    "api": "backend",
    "backend": "backend",
    "auth": "auth",
    "mongodb": "mongodb",
    "ai_gateway": "ai_gateway",
    "resume_pipeline": "resume_pipeline",
    "ats": "ats",
    "cloudinary": "cloudinary",
    "job_matching": "job_matching",
}

_TITLE_MAP = {
    "DB_PRIMARY_CONNECT_FAILED": "MongoDB primary connection failure",
    "AI_PROVIDER_FAILED": "AI provider failed — fallback triggered",
    "AI_GATEWAY_EXHAUSTED": "All AI Gateway providers unavailable",
    "RESUME_AI_ASSIST_UNAVAILABLE": "Resume AI assist unavailable",
    "RESUME_EXTRACTION_FAILED": "Resume extraction failed",
    "RESUME_UPLOAD_EXTRACTION_FAILED": "Resume upload extraction failed",
    "RESUME_VALIDATION_FAILED": "Resume upload validation rejected",
    "RESUME_UPLOAD_VALIDATION_FAILED": "Resume upload validation rejected",
    "ATS_ANALYSIS_FAILED": "ATS analysis failed",
    "CLOUDINARY_UPLOAD_FAILED": "Cloudinary storage upload failed",
    "JOB_AUTO_SYNC_FAILED": "Live job API sync failed",
    "JOB_AI_ANALYSIS_FAILED": "Job AI analysis failed",
    "HTTP_SERVER_ERROR": "Backend HTTP 5xx server error",
    "HTTP_SLOW_REQUEST": "Slow backend request detected",
    "UNHANDLED_EXCEPTION": "Unhandled backend exception",
    "AUTH_RATE_LIMITED": "Authentication rate limit triggered",
    "AUTH_ACCOUNT_LOCKED": "Account temporarily locked",
}


def _safe_text(val: Any, max_len: int = 400) -> str:
    from app.services.devops_logger import sanitize_log_text

    return sanitize_log_text(val, max_len)


def _norm_service(module_name: str) -> str:
    cleaned = str(module_name or "backend").strip().lower()
    return _MODULE_TO_SERVICE.get(cleaned, cleaned or "backend")


def _classify_alert(log_doc: Dict[str, Any]) -> Optional[Dict[str, str]]:
    """Map a real DevOps log document to an alert spec, or None if non-actionable."""
    sev = str(log_doc.get("severity") or "INFO").upper()
    code = str(log_doc.get("event_code") or "").upper()
    service = _norm_service(str(log_doc.get("module") or "backend"))
    msg = _safe_text(log_doc.get("message") or f"{service} event: {code}", 400)

    if code in _RECOVERY_EVENT_CODES:
        return {
            "kind": "recovery",
            "service": _RECOVERY_EVENT_CODES[code] or service,
            "severity": "RECOVERED",
            "title": f"{(_RECOVERY_EVENT_CODES[code] or service).replace('_', ' ').title()} recovered",
            "message": msg,
            "dedupe_key": f"{_RECOVERY_EVENT_CODES[code] or service}:RECOVERED",
        }

    if sev in ("ERROR", "CRITICAL"):
        alert_sev = sev
    elif sev == "WARNING" and code in _ACTIONABLE_WARNING_CODES:
        alert_sev = "WARNING"
    else:
        return None

    title = _TITLE_MAP.get(code) or f"{service.replace('_', ' ').title()}: {code.replace('_', ' ').title()}"
    return {
        "kind": "alert",
        "service": service,
        "severity": alert_sev,
        "title": _safe_text(title, 140),
        "message": msg,
        "dedupe_key": f"{service}:{code}",
    }


def _to_item(doc: Dict[str, Any]) -> DevOpsAlertItem:
    def _iso(v: Any) -> Optional[str]:
        if isinstance(v, datetime):
            return (v.astimezone(timezone.utc) if v.tzinfo else v.replace(tzinfo=timezone.utc)).isoformat()
        return str(v) if v else None

    return DevOpsAlertItem(
        id=str(doc.get("id") or doc.get("_id") or ""),
        title=_safe_text(doc.get("title") or "DevOps Alert", 140),
        message=_safe_text(doc.get("message") or "", 400),
        severity=str(doc.get("severity") or "INFO").upper(),
        service=str(doc.get("service") or "backend"),
        status=str(doc.get("status") or "active"),
        created_at=_iso(doc.get("created_at")) or "",
        last_seen_at=_iso(doc.get("last_seen_at")) or "",
        occurrence_count=max(1, int(doc.get("occurrence_count") or 1)),
        is_read=bool(doc.get("is_read", False)),
        resolved_at=_iso(doc.get("resolved_at")),
    )


async def record_service_recovery(
    db: Optional[AsyncIOMotorDatabase],
    *,
    service: str,
    message: str = "",
) -> bool:
    """Resolve active alerts for a service and record a single RECOVERED message if any were active."""
    if db is None:
        return False
    col = getattr(db, "devops_alerts", None)
    if col is None:
        return False

    svc = _norm_service(service)
    now = datetime.now(timezone.utc)
    resolved_any = False

    try:
        async for doc in col.find({"service": svc, "status": "active"}):
            if str(doc.get("severity") or "").upper() == "RECOVERED":
                continue
            await col.update_one(
                {"id": doc["id"]},
                {"$set": {"status": "resolved", "resolved_at": now, "last_seen_at": now}},
            )
            resolved_any = True

        if not resolved_any:
            return False

        dedupe_key = f"{svc}:RECOVERED"
        existing_rec = await col.find_one({"dedupe_key": dedupe_key, "status": "resolved"})
        rec_msg = _safe_text(
            message or f"{svc.replace('_', ' ').title()} returned to normal operation.",
            400,
        )
        if existing_rec:
            await col.update_one(
                {"id": existing_rec["id"]},
                {
                    "$set": {
                        "message": rec_msg,
                        "last_seen_at": now,
                        "resolved_at": now,
                        "is_read": False,
                    },
                    "$inc": {"occurrence_count": 1},
                },
            )
        else:
            await col.insert_one({
                "id": f"alt_{uuid.uuid4().hex[:16]}",
                "dedupe_key": dedupe_key,
                "title": f"{svc.replace('_', ' ').title()} recovered",
                "message": rec_msg,
                "severity": "RECOVERED",
                "service": svc,
                "status": "resolved",
                "created_at": now,
                "last_seen_at": now,
                "occurrence_count": 1,
                "is_read": False,
                "resolved_at": now,
            })
        return True
    except Exception as exc:
        logger.debug("record_service_recovery skipped (non-fatal): %s", type(exc).__name__)
        return False


async def maybe_trigger_alert_from_log(
    db: Optional[AsyncIOMotorDatabase],
    log_doc: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """Create, deduplicate, or recover a DevOps alert from a real structured log document."""
    if db is None:
        return None
    col = getattr(db, "devops_alerts", None)
    if col is None:
        return None

    spec = _classify_alert(log_doc)
    if not spec:
        return None

    if spec["kind"] == "recovery":
        await record_service_recovery(db, service=spec["service"], message=spec["message"])
        return None

    now = datetime.now(timezone.utc)
    try:
        existing = await col.find_one({"dedupe_key": spec["dedupe_key"], "status": "active"})
        if existing:
            last_seen = existing.get("last_seen_at")
            elapsed = float("inf")
            if isinstance(last_seen, datetime):
                ls_utc = last_seen.astimezone(timezone.utc) if last_seen.tzinfo else last_seen.replace(tzinfo=timezone.utc)
                elapsed = (now - ls_utc).total_seconds()
            updates: Dict[str, Any] = {
                "last_seen_at": now,
                "message": spec["message"],
                "severity": spec["severity"],
                "occurrence_count": int(existing.get("occurrence_count") or 1) + 1,
            }
            # Cooldown anti-flood: only re-flag unread after cooldown for ERROR/CRITICAL
            if elapsed >= ALERT_COOLDOWN_SECONDS and spec["severity"] in ("ERROR", "CRITICAL"):
                updates["is_read"] = False
            await col.update_one({"id": existing["id"]}, {"$set": updates})
            return {**existing, **updates}

        doc = {
            "id": f"alt_{uuid.uuid4().hex[:16]}",
            "dedupe_key": spec["dedupe_key"],
            "title": spec["title"],
            "message": spec["message"],
            "severity": spec["severity"],
            "service": spec["service"],
            "status": "active",
            "created_at": now,
            "last_seen_at": now,
            "occurrence_count": 1,
            "is_read": False,
            "resolved_at": None,
        }
        await col.insert_one(dict(doc))
        return doc
    except Exception as exc:
        logger.debug("maybe_trigger_alert_from_log skipped (non-fatal): %s", type(exc).__name__)
        return None


async def get_unread_alerts_count(db: AsyncIOMotorDatabase) -> DevOpsAlertsUnreadResponse:
    col = getattr(db, "devops_alerts", None)
    if col is None:
        return DevOpsAlertsUnreadResponse()
    unread = await col.count_documents({"is_read": False})
    active = await col.count_documents({"status": "active"})
    critical_active = await col.count_documents({"status": "active", "severity": "CRITICAL"})
    return DevOpsAlertsUnreadResponse(
        unread_count=int(unread),
        active_count=int(active),
        critical_active_count=int(critical_active),
    )


async def list_devops_alerts(
    db: AsyncIOMotorDatabase,
    *,
    search: str = "",
    severity: str = "all",
    status_filter: str = "all",
    page: int = 1,
    page_size: int = 20,
) -> DevOpsAlertsListResponse:
    col = getattr(db, "devops_alerts", None)
    if col is None:
        return DevOpsAlertsListResponse(page=page, page_size=page_size)

    search_l = (search or "").strip().lower()
    sev_u = (severity or "all").strip().upper()
    st_l = (status_filter or "all").strip().lower()

    docs: List[Dict[str, Any]] = []
    async for d in col.find({}):
        docs.append(d)

    unread_count = sum(1 for d in docs if not d.get("is_read", False))
    active_count = sum(1 for d in docs if str(d.get("status") or "active") == "active")
    critical_active_count = sum(
        1 for d in docs if str(d.get("status") or "active") == "active" and str(d.get("severity") or "").upper() == "CRITICAL"
    )
    resolved_count = sum(1 for d in docs if str(d.get("status") or "") == "resolved")

    filtered: List[Dict[str, Any]] = []
    for d in docs:
        if sev_u != "ALL" and str(d.get("severity") or "").upper() != sev_u:
            continue
        if st_l == "unread" and d.get("is_read", False):
            continue
        elif st_l in ("active", "resolved") and str(d.get("status") or "active").lower() != st_l:
            continue
        if search_l:
            hay = " ".join([
                str(d.get("title") or ""),
                str(d.get("message") or ""),
                str(d.get("service") or ""),
                str(d.get("severity") or ""),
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

    return DevOpsAlertsListResponse(
        items=[_to_item(d) for d in page_docs],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        unread_count=unread_count,
        active_count=active_count,
        critical_active_count=critical_active_count,
        resolved_count=resolved_count,
    )


async def mark_alert_read(db: AsyncIOMotorDatabase, alert_id: str) -> DevOpsAlertItem:
    col = getattr(db, "devops_alerts", None)
    if col is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")
    doc = await col.find_one({"id": str(alert_id).strip()})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")
    await col.update_one({"id": doc["id"]}, {"$set": {"is_read": True}})
    doc["is_read"] = True
    return _to_item(doc)


async def mark_all_alerts_read(db: AsyncIOMotorDatabase) -> Dict[str, int]:
    col = getattr(db, "devops_alerts", None)
    if col is None:
        return {"marked_read": 0}
    count = 0
    async for doc in col.find({"is_read": False}):
        await col.update_one({"id": doc["id"]}, {"$set": {"is_read": True}})
        count += 1
    return {"marked_read": count}


async def resolve_alert(db: AsyncIOMotorDatabase, alert_id: str) -> DevOpsAlertItem:
    col = getattr(db, "devops_alerts", None)
    if col is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")
    doc = await col.find_one({"id": str(alert_id).strip()})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")
    now = datetime.now(timezone.utc)
    await col.update_one(
        {"id": doc["id"]},
        {"$set": {"status": "resolved", "resolved_at": now, "is_read": True}},
    )
    doc["status"] = "resolved"
    doc["resolved_at"] = now
    doc["is_read"] = True
    return _to_item(doc)
