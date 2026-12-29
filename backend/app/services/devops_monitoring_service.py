"""
app/services/devops_monitoring_service.py
-----------------------------------------
Read-only monitoring, deployment status, performance/security summary,
and time-range analytics service for the Bimba AI DevOps Command Center.

Covers:
  - Phase 10: Honest deployment metadata & manual rollback checklist.
  - Phase 11: Aggregated API performance + sanitized security event summary.
  - Phase 13: Real-data analytics (24h / 7d / 30d) and consolidated overview.

Design guarantees:
  - Never fabricates deployment metadata, commit IDs, or historical analytics.
  - Never exposes secrets, tokens, API keys, or MongoDB URIs.
  - Uses existing collections (`devops_logs`, `devops_alerts`, `devops_incidents`,
    `ai_request_logs`) without introducing duplicate storage.
"""
from __future__ import annotations

import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import settings
from app.core.observability import metrics_collector
from app.services.ai_service import ai_gateway
from app.services.devops_alerts_service import get_unread_alerts_count
from app.services.devops_logger import sanitize_log_text

_RANGE_HOURS = {
    "24h": 24,
    "7d": 24 * 7,
    "30d": 24 * 30,
}

MANUAL_ROLLBACK_STEPS = [
    {
        "step": 1,
        "title": "Identify the failing deployment",
        "detail": "Confirm the failing commit, timestamp, and service error inside Render or Vercel deployment logs.",
    },
    {
        "step": 2,
        "title": "Verify the previous stable version",
        "detail": "Locate the last known-good Ready/Live deployment in Render (backend) or Vercel (frontend).",
    },
    {
        "step": 3,
        "title": "Initiate rollback in the hosting platform",
        "detail": "Use Render 'Rollback' or Vercel 'Promote to Production' / 'Instant Rollback' manually. Do not auto-revert production.",
    },
    {
        "step": 4,
        "title": "Verify backend and frontend health",
        "detail": "Check /api/v1/health (database connected, services true) and load the deployed frontend login route.",
    },
    {
        "step": 5,
        "title": "Confirm critical application functionality",
        "detail": "Spot-check sign-in, resume upload/analysis, ATS scoring, and job matching before resolving the incident.",
    },
]


def _has_real_key(val: str) -> bool:
    cleaned = (val or "").strip().lower()
    return bool(cleaned) and not cleaned.startswith("your-") and cleaned not in {"changeme", "none", "null"}


def _detect_commit_identifier() -> Optional[str]:
    for env_name in ("RENDER_GIT_COMMIT", "VERCEL_GIT_COMMIT_SHA", "GIT_COMMIT", "COMMIT_SHA"):
        val = (os.getenv(env_name) or "").strip()
        if val:
            return sanitize_log_text(val[:40], 40)
    return None


def _as_utc(value: Any) -> Optional[datetime]:
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str) and value.strip():
        try:
            parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            return parsed.astimezone(timezone.utc) if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


async def _check_db_health(db: Optional[AsyncIOMotorDatabase]) -> Dict[str, Any]:
    if db is None:
        return {"status": "unreachable", "latency_ms": None, "message": "Database handle unavailable."}
    t0 = time.perf_counter()
    try:
        await db.command("ping")
        return {
            "status": "healthy",
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            "message": "MongoDB ping succeeded.",
        }
    except Exception as exc:
        return {
            "status": "unreachable",
            "latency_ms": None,
            "message": f"MongoDB ping failed ({type(exc).__name__}).",
        }


async def get_deployment_status(db: Optional[AsyncIOMotorDatabase]) -> Dict[str, Any]:
    """Phase 10: Return honest deployment metadata, live dependency health, and rollback steps."""
    now_iso = datetime.now(timezone.utc).isoformat()
    commit_sha = _detect_commit_identifier()
    env_name = str(getattr(settings, "ENVIRONMENT", "production") or "production").lower()
    app_version = (os.getenv("APP_VERSION") or "2.0.0").strip()
    db_health = await _check_db_health(db)
    ai_health = ai_gateway.get_provider_monitoring_snapshot()
    err_summary = metrics_collector.error_summary()

    metadata_available = bool(commit_sha)
    limitations: List[str] = []
    if not metadata_available:
        limitations.append(
            "Hosting commit identifier is not present in runtime environment variables (RENDER_GIT_COMMIT / GIT_COMMIT)."
        )
    limitations.append(
        "Direct Vercel/Render deployment APIs are not connected; external frontend deployment status is reported honestly as unavailable."
    )

    # Pull recent deployment- or outage-related alerts from existing devops_alerts
    recent_alerts: List[Dict[str, Any]] = []
    if db is not None and getattr(db, "devops_alerts", None) is not None:
        try:
            async for doc in db.devops_alerts.find({}):
                if str(doc.get("service") or "") in ("backend", "mongodb", "ai_gateway"):
                    recent_alerts.append({
                        "id": str(doc.get("id") or ""),
                        "title": sanitize_log_text(doc.get("title") or "", 140),
                        "severity": str(doc.get("severity") or "INFO").upper(),
                        "service": str(doc.get("service") or "backend"),
                        "status": str(doc.get("status") or "active"),
                        "last_seen_at": (_as_utc(doc.get("last_seen_at")) or datetime.now(timezone.utc)).isoformat(),
                    })
            recent_alerts.sort(key=lambda a: a["last_seen_at"], reverse=True)
            recent_alerts = recent_alerts[:8]
        except Exception:
            recent_alerts = []

    services = [
        {
            "key": "backend",
            "name": "FastAPI Backend",
            "environment": env_name,
            "version": app_version,
            "commit": commit_sha,
            "status": "healthy" if err_summary["alert_level"] == "ok" else "degraded",
            "last_checked_at": now_iso,
            "uptime_seconds": metrics_collector.uptime_seconds,
        },
        {
            "key": "mongodb",
            "name": "MongoDB Atlas",
            "environment": env_name,
            "version": None,
            "commit": None,
            "status": db_health["status"],
            "latency_ms": db_health["latency_ms"],
            "last_checked_at": now_iso,
        },
        {
            "key": "ai_gateway",
            "name": "AI Gateway",
            "environment": env_name,
            "version": " -> ".join(ai_health["fallback_chain"]),
            "commit": None,
            "status": ai_health["status"],
            "last_checked_at": ai_health["last_checked_at"],
        },
        {
            "key": "cloudinary",
            "name": "Cloudinary Storage",
            "environment": env_name,
            "version": None,
            "commit": None,
            "status": "configured"
            if (_has_real_key(settings.CLOUDINARY_CLOUD_NAME) and _has_real_key(settings.CLOUDINARY_API_KEY))
            else "unconfigured",
            "last_checked_at": now_iso,
        },
        {
            "key": "frontend",
            "name": "Frontend Web App (Vercel)",
            "environment": env_name,
            "version": None,
            "commit": None,
            "status": "not_connected",
            "last_checked_at": now_iso,
            "note": "Vercel API is not connected to the backend.",
        },
    ]

    return {
        "environment": env_name,
        "app_version": app_version,
        "commit_sha": commit_sha,
        "metadata_available": metadata_available,
        "checked_at": now_iso,
        "limitations": limitations,
        "services": services,
        "recent_deployment_alerts": recent_alerts,
        "rollback_procedure": MANUAL_ROLLBACK_STEPS,
    }


async def get_performance_and_security(db: Optional[AsyncIOMotorDatabase]) -> Dict[str, Any]:
    """Phase 11: Return bounded runtime performance telemetry and sanitized security events."""
    snap = metrics_collector.snapshot()
    db_sec_events: List[Dict[str, Any]] = []
    if db is not None and getattr(db, "devops_logs", None) is not None:
        try:
            async for doc in db.devops_logs.find({}):
                code = str(doc.get("event_code") or "").upper()
                mod = str(doc.get("module") or "").lower()
                if code in ("HTTP_401", "HTTP_403", "HTTP_429", "AUTH_RATE_LIMITED", "AUTH_ACCOUNT_LOCKED", "AUTH_LOGIN_FAILED") or mod == "auth":
                    ts = _as_utc(doc.get("timestamp"))
                    db_sec_events.append({
                        "timestamp": ts.isoformat() if ts else "",
                        "request_id": sanitize_log_text(doc.get("request_id") or "", 64),
                        "event_type": code.lower(),
                        "method": doc.get("http_method"),
                        "path": sanitize_log_text(str(doc.get("route") or "").split("?", 1)[0], 180),
                        "status_code": doc.get("status_code"),
                        "severity": str(doc.get("severity") or "WARNING").upper(),
                        "message": sanitize_log_text(doc.get("message") or "", 240),
                    })
            db_sec_events.sort(key=lambda e: e["timestamp"], reverse=True)
            db_sec_events = db_sec_events[:25]
        except Exception:
            db_sec_events = []

    mem_sec = snap.get("security_summary") or {"total_events": 0, "recent_events": []}
    return {
        "metrics": snap,
        "security": {
            "runtime_event_count": int(mem_sec.get("total_events") or 0),
            "persisted_event_count": len(db_sec_events),
            "recent_runtime_events": mem_sec.get("recent_events") or [],
            "recent_persisted_events": db_sec_events,
        },
        "retention": {
            "devops_log_retention_days": int(getattr(settings, "DEVOPS_LOG_RETENTION_DAYS", 30) or 30),
            "devops_incident_retention_days": int(getattr(settings, "DEVOPS_INCIDENT_RETENTION_DAYS", 90) or 90),
        },
    }


async def get_devops_analytics(
    db: Optional[AsyncIOMotorDatabase],
    *,
    time_range: str = "24h",
) -> Dict[str, Any]:
    """Phase 13: Real-data DevOps analytics across 24h / 7d / 30d without fabricating history."""
    key = time_range if time_range in _RANGE_HOURS else "24h"
    hours = _RANGE_HOURS[key]
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)

    log_counts = {"total": 0, "INFO": 0, "SUCCESS": 0, "WARNING": 0, "ERROR": 0, "CRITICAL": 0}
    security_events = 0
    error_trend: Dict[str, int] = {}
    if db is not None and getattr(db, "devops_logs", None) is not None:
        try:
            async for doc in db.devops_logs.find({}):
                ts = _as_utc(doc.get("timestamp"))
                if not ts or ts < cutoff:
                    continue
                log_counts["total"] += 1
                sev = str(doc.get("severity") or "INFO").upper()
                if sev in log_counts:
                    log_counts[sev] += 1
                code = str(doc.get("event_code") or "").upper()
                if code in ("HTTP_401", "HTTP_403", "HTTP_429", "AUTH_RATE_LIMITED", "AUTH_ACCOUNT_LOCKED", "AUTH_LOGIN_FAILED"):
                    security_events += 1
                if sev in ("ERROR", "CRITICAL", "WARNING"):
                    bucket = ts.strftime("%Y-%m-%d %H:00") if key == "24h" else ts.strftime("%Y-%m-%d")
                    error_trend[bucket] = error_trend.get(bucket, 0) + 1
        except Exception:
            pass

    alert_stats = {"total": 0, "active": 0, "resolved": 0, "by_severity": {}}
    if db is not None and getattr(db, "devops_alerts", None) is not None:
        try:
            async for doc in db.devops_alerts.find({}):
                ts = _as_utc(doc.get("last_seen_at") or doc.get("created_at"))
                if not ts or ts < cutoff:
                    continue
                alert_stats["total"] += 1
                if str(doc.get("status") or "active") == "resolved":
                    alert_stats["resolved"] += 1
                else:
                    alert_stats["active"] += 1
                sev = str(doc.get("severity") or "INFO").upper()
                alert_stats["by_severity"][sev] = alert_stats["by_severity"].get(sev, 0) + 1
        except Exception:
            pass

    incident_stats = {"total": 0, "open": 0, "resolved": 0, "manual_review": 0}
    if db is not None and getattr(db, "devops_incidents", None) is not None:
        try:
            async for doc in db.devops_incidents.find({}):
                ts = _as_utc(doc.get("last_seen_at") or doc.get("first_seen_at"))
                if not ts or ts < cutoff:
                    continue
                incident_stats["total"] += 1
                if str(doc.get("status") or "active") == "resolved":
                    incident_stats["resolved"] += 1
                else:
                    incident_stats["open"] += 1
                    if doc.get("manual_review_required"):
                        incident_stats["manual_review"] += 1
        except Exception:
            pass

    ai_stats = {"total": 0, "success": 0, "failed": 0, "fallback_used": 0, "by_provider": {}}
    if db is not None and getattr(db, "ai_request_logs", None) is not None:
        try:
            async for doc in db.ai_request_logs.find({}):
                ts = _as_utc(doc.get("created_at"))
                if not ts or ts < cutoff:
                    continue
                ai_stats["total"] += 1
                if doc.get("status") == "success":
                    ai_stats["success"] += 1
                else:
                    ai_stats["failed"] += 1
                if doc.get("fallback_used"):
                    ai_stats["fallback_used"] += 1
                prov = str(doc.get("provider") or "none")
                ai_stats["by_provider"][prov] = ai_stats["by_provider"].get(prov, 0) + 1
        except Exception:
            pass

    snap = metrics_collector.snapshot()
    return {
        "range": key,
        "since": cutoff.isoformat(),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "data_source": "mongodb_and_runtime_metrics",
        "logs": log_counts,
        "error_trend": [{"bucket": k, "count": error_trend[k]} for k in sorted(error_trend.keys())],
        "alerts": alert_stats,
        "incidents": incident_stats,
        "ai_requests": ai_stats,
        "security_event_count": security_events,
        "runtime_latency_ms": snap.get("latency_ms"),
        "runtime_error_rate_pct": snap.get("error_rate_pct"),
        "runtime_uptime_seconds": snap.get("uptime_seconds"),
        "has_historical_data": bool(
            log_counts["total"] or alert_stats["total"] or incident_stats["total"] or ai_stats["total"]
        ),
    }


async def get_devops_overview(
    db: Optional[AsyncIOMotorDatabase],
    *,
    time_range: str = "24h",
) -> Dict[str, Any]:
    """Consolidated single-call DevOps overview reusing all Phase 4–13 telemetry."""
    deployment = await get_deployment_status(db)
    ai_health = ai_gateway.get_provider_monitoring_snapshot()
    perf = await get_performance_and_security(db)
    analytics = await get_devops_analytics(db, time_range=time_range)
    unread = await get_unread_alerts_count(db) if db is not None else None

    return {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "system_health": (
            "healthy"
            if all(s["status"] in ("healthy", "standby", "configured", "not_connected", "unconfigured") for s in deployment["services"])
            else "degraded"
        ),
        "alerts": {
            "unread_count": unread.unread_count if unread else 0,
            "active_count": unread.active_count if unread else 0,
            "critical_active_count": unread.critical_active_count if unread else 0,
        },
        "incidents": analytics["incidents"],
        "deployment": deployment,
        "ai_health": ai_health,
        "performance": perf["metrics"],
        "security_event_count": perf["security"]["runtime_event_count"] + perf["security"]["persisted_event_count"],
        "analytics": analytics,
    }
