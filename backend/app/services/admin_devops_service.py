"""
app/services/admin_devops_service.py
------------------------------------
Read-only query service for `db.devops_logs` (Phase 2 – DevOps Command Center).
Supports search, severity, module, request_id, date-range filtering, sorting,
and pagination with strict output sanitization.
"""
from __future__ import annotations

import math
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import settings
from app.schemas.admin_devops import DevOpsLogItem, DevOpsLogsListResponse
from app.services.devops_logger import sanitize_error_details, sanitize_log_text

_SEVERITY_RANK = {
    "CRITICAL": 5,
    "ERROR": 4,
    "WARNING": 3,
    "SUCCESS": 2,
    "INFO": 1,
}


def _parse_iso_date(raw: str, *, end_of_day: bool = False) -> Optional[datetime]:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return None
    try:
        if len(cleaned) == 10 and re.match(r"^\d{4}-\d{2}-\d{2}$", cleaned):
            dt = datetime.strptime(cleaned, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            if end_of_day:
                return dt + timedelta(days=1) - timedelta(microseconds=1)
            return dt
        parsed = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            return parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except ValueError:
        return None


def _doc_to_item(doc: Dict[str, Any]) -> DevOpsLogItem:
    ts = doc.get("timestamp")
    ts_iso = (
        ts.astimezone(timezone.utc).isoformat()
        if isinstance(ts, datetime) and ts.tzinfo
        else ts.replace(tzinfo=timezone.utc).isoformat()
        if isinstance(ts, datetime)
        else str(ts or "")
    )
    return DevOpsLogItem(
        log_id=str(doc.get("log_id") or doc.get("_id") or ""),
        timestamp=ts_iso,
        severity=str(doc.get("severity") or "INFO").upper(),
        module=str(doc.get("module") or "system"),
        event_code=str(doc.get("event_code") or "EVENT"),
        message=sanitize_log_text(doc.get("message") or "", 500),
        request_id=str(doc.get("request_id") or ""),
        http_method=str(doc["http_method"]) if doc.get("http_method") else None,
        route=sanitize_log_text(doc["route"], 200) if doc.get("route") else None,
        status_code=int(doc["status_code"]) if doc.get("status_code") is not None else None,
        duration_ms=float(doc["duration_ms"]) if doc.get("duration_ms") is not None else None,
        environment=str(doc.get("environment") or "production"),
        error_details=sanitize_error_details(doc.get("error_details")),
        incident_id=str(doc["incident_id"]) if doc.get("incident_id") else None,
    )


def _match_filters_in_memory(
    doc: Dict[str, Any],
    *,
    search_l: str,
    severity_u: str,
    module_l: str,
    request_id_l: str,
    dt_from: Optional[datetime],
    dt_to: Optional[datetime],
) -> bool:
    if severity_u and severity_u != "ALL":
        if str(doc.get("severity") or "").upper() != severity_u:
            return False
    if module_l and module_l != "all":
        if str(doc.get("module") or "").lower() != module_l:
            return False
    if request_id_l:
        if request_id_l not in str(doc.get("request_id") or "").lower():
            return False
    ts = doc.get("timestamp")
    if isinstance(ts, datetime):
        ts_utc = ts.astimezone(timezone.utc) if ts.tzinfo else ts.replace(tzinfo=timezone.utc)
        if dt_from and ts_utc < dt_from:
            return False
        if dt_to and ts_utc > dt_to:
            return False
    elif dt_from or dt_to:
        return False
    if search_l:
        haystack = " ".join(
            [
                str(doc.get("log_id") or ""),
                str(doc.get("message") or ""),
                str(doc.get("event_code") or ""),
                str(doc.get("module") or ""),
                str(doc.get("route") or ""),
                str(doc.get("request_id") or ""),
            ]
        ).lower()
        if search_l not in haystack:
            return False
    return True


async def list_devops_logs(
    db: AsyncIOMotorDatabase,
    *,
    search: str = "",
    severity: str = "all",
    module: str = "all",
    request_id: str = "",
    date_from: str = "",
    date_to: str = "",
    sort: str = "newest",
    page: int = 1,
    page_size: int = 20,
) -> DevOpsLogsListResponse:
    """Query structured DevOps logs with safe filtering, sorting, and pagination."""
    retention_days = max(1, min(365, int(getattr(settings, "DEVOPS_LOG_RETENTION_DAYS", 30) or 30)))
    col = getattr(db, "devops_logs", None)
    if col is None:
        return DevOpsLogsListResponse(page=page, page_size=page_size, retention_days=retention_days)

    search_clean = (search or "").strip()
    severity_u = (severity or "all").strip().upper()
    module_l = (module or "all").strip().lower()
    req_id_clean = (request_id or "").strip()
    dt_from = _parse_iso_date(date_from, end_of_day=False)
    dt_to = _parse_iso_date(date_to, end_of_day=True)
    sort_key = (sort or "newest").strip().lower()

    # Build MongoDB filter query
    query: Dict[str, Any] = {}
    if severity_u and severity_u != "ALL":
        query["severity"] = severity_u
    if module_l and module_l != "all":
        query["module"] = module_l
    if req_id_clean:
        query["request_id"] = {"$regex": re.escape(req_id_clean), "$options": "i"}
    if dt_from or dt_to:
        ts_range: Dict[str, Any] = {}
        if dt_from:
            ts_range["$gte"] = dt_from
        if dt_to:
            ts_range["$lte"] = dt_to
        query["timestamp"] = ts_range
    if search_clean:
        esc = re.escape(search_clean)
        query["$or"] = [
            {"log_id": {"$regex": esc, "$options": "i"}},
            {"message": {"$regex": esc, "$options": "i"}},
            {"event_code": {"$regex": esc, "$options": "i"}},
            {"module": {"$regex": esc, "$options": "i"}},
            {"route": {"$regex": esc, "$options": "i"}},
            {"request_id": {"$regex": esc, "$options": "i"}},
        ]

    # Try native Motor aggregation/query path first; fall back cleanly for lightweight test doubles.
    try:
        modules_raw = await col.distinct("module") if hasattr(col, "distinct") else []
        modules = sorted({str(m).lower() for m in modules_raw if m})
    except Exception:
        modules = []

    use_memory_sort = sort_key == "severity"
    try:
        if use_memory_sort:
            docs: List[Dict[str, Any]] = []
            async for doc in col.find(query):
                docs.append(doc)
            if not modules:
                modules = sorted({str(d.get("module") or "").lower() for d in docs if d.get("module")})
            docs.sort(
                key=lambda d: (
                    _SEVERITY_RANK.get(str(d.get("severity") or "").upper(), 0),
                    d.get("timestamp") if isinstance(d.get("timestamp"), datetime) else datetime.min.replace(tzinfo=timezone.utc),
                ),
                reverse=True,
            )
            total = len(docs)
            total_pages = max(1, math.ceil(total / page_size)) if total else 1
            start = (page - 1) * page_size
            page_docs = docs[start : start + page_size]
        else:
            sort_dir = 1 if sort_key == "oldest" else -1
            total = await col.count_documents(query)
            total_pages = max(1, math.ceil(total / page_size)) if total else 1
            skip = (page - 1) * page_size
            cursor = col.find(query).sort("timestamp", sort_dir).skip(skip).limit(page_size)
            page_docs = await cursor.to_list(length=page_size)
    except Exception:
        # In-memory fallback for lightweight unit-test fakes that do not support $regex / .sort()
        all_docs: List[Dict[str, Any]] = []
        async for doc in col.find({}):
            all_docs.append(doc)
        if not modules:
            modules = sorted({str(d.get("module") or "").lower() for d in all_docs if d.get("module")})
        filtered = [
            d
            for d in all_docs
            if _match_filters_in_memory(
                d,
                search_l=search_clean.lower(),
                severity_u=severity_u,
                module_l=module_l,
                request_id_l=req_id_clean.lower(),
                dt_from=dt_from,
                dt_to=dt_to,
            )
        ]
        if sort_key == "severity":
            filtered.sort(
                key=lambda d: (
                    _SEVERITY_RANK.get(str(d.get("severity") or "").upper(), 0),
                    d.get("timestamp") if isinstance(d.get("timestamp"), datetime) else datetime.min.replace(tzinfo=timezone.utc),
                ),
                reverse=True,
            )
        else:
            filtered.sort(
                key=lambda d: d.get("timestamp") if isinstance(d.get("timestamp"), datetime) else datetime.min.replace(tzinfo=timezone.utc),
                reverse=(sort_key != "oldest"),
            )
        total = len(filtered)
        total_pages = max(1, math.ceil(total / page_size)) if total else 1
        start = (page - 1) * page_size
        page_docs = filtered[start : start + page_size]

    return DevOpsLogsListResponse(
        items=[_doc_to_item(d) for d in page_docs],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        modules=modules,
        retention_days=retention_days,
        streaming_mode="polling",
    )


async def get_devops_log_detail(db: AsyncIOMotorDatabase, log_id: str) -> DevOpsLogItem:
    col = getattr(db, "devops_logs", None)
    if col is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Log entry not found.")
    doc = await col.find_one({"log_id": str(log_id).strip()})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Log entry not found.")
    return _doc_to_item(doc)
