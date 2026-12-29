"""
app/api/v1/endpoints/admin_devops.py
------------------------------------
Protected Admin API endpoints for the DevOps Command Center (Phase 2: System Logs).
Enforces `get_current_admin` on the backend.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.v1.endpoints.auth import get_current_admin
from app.db.mongodb import get_database
from app.schemas.admin_devops import (
    DevOpsAlertItem,
    DevOpsAlertsListResponse,
    DevOpsAlertsUnreadResponse,
    DevOpsLogItem,
    DevOpsLogsListResponse,
)
from app.services.admin_devops_service import get_devops_log_detail, list_devops_logs
from app.services.ai_service import ai_gateway
from app.services.devops_alerts_service import (
    get_unread_alerts_count,
    list_devops_alerts,
    mark_alert_read,
    mark_all_alerts_read,
    resolve_alert,
)
from app.services.devops_diagnostics_service import (
    list_diagnostics_and_incidents,
    resolve_incident,
    run_safe_recovery_check,
)
from app.services.devops_monitoring_service import (
    get_deployment_status,
    get_devops_analytics,
    get_devops_overview,
    get_performance_and_security,
)


class IncidentResolvePayload(BaseModel):
    note: str = Field("", max_length=240)

router = APIRouter(prefix="/admin/devops", tags=["Admin DevOps Center"])


@router.get("/logs", response_model=DevOpsLogsListResponse)
async def admin_devops_logs_list(
    search: str = Query("", max_length=150),
    severity: str = Query("all", pattern="^(?i)(all|INFO|SUCCESS|WARNING|ERROR|CRITICAL)$"),
    module: str = Query("all", max_length=60),
    request_id: str = Query("", max_length=80),
    date_from: str = Query("", max_length=32),
    date_to: str = Query("", max_length=32),
    sort: str = Query("newest", pattern="^(newest|oldest|severity)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """List sanitized DevOps structured logs with filtering, sorting, and pagination."""
    return await list_devops_logs(
        db,
        search=search,
        severity=severity,
        module=module,
        request_id=request_id,
        date_from=date_from,
        date_to=date_to,
        sort=sort,
        page=page,
        page_size=page_size,
    )


@router.get("/logs/{log_id}", response_model=DevOpsLogItem)
async def admin_devops_log_detail(
    log_id: str,
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Return a single sanitized DevOps log entry by unique `log_id`."""
    return await get_devops_log_detail(db, log_id)


# ── Phase 4: DevOps Alerts & Messages ────────────────────────────────────────

@router.get("/alerts/unread-count", response_model=DevOpsAlertsUnreadResponse)
async def admin_devops_alerts_unread_count(
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await get_unread_alerts_count(db)


@router.get("/alerts", response_model=DevOpsAlertsListResponse)
async def admin_devops_alerts_list(
    search: str = Query("", max_length=150),
    severity: str = Query("all", pattern="^(?i)(all|INFO|WARNING|ERROR|CRITICAL|RECOVERED)$"),
    status_filter: str = Query("all", alias="status", pattern="^(?i)(all|active|resolved|unread)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await list_devops_alerts(
        db,
        search=search,
        severity=severity,
        status_filter=status_filter,
        page=page,
        page_size=page_size,
    )


@router.patch("/alerts/read-all")
async def admin_devops_alerts_read_all(
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await mark_all_alerts_read(db)


@router.patch("/alerts/{alert_id}/read", response_model=DevOpsAlertItem)
async def admin_devops_alert_mark_read(
    alert_id: str,
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await mark_alert_read(db, alert_id)


@router.patch("/alerts/{alert_id}/resolve", response_model=DevOpsAlertItem)
async def admin_devops_alert_resolve(
    alert_id: str,
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await resolve_alert(db, alert_id)


# ── Phase 7: AI Service Monitoring ───────────────────────────────────────────

@router.get("/ai-health")
async def admin_devops_ai_health(
    _admin: dict = Depends(get_current_admin),
):
    """Return live sanitized AI provider availability, latency, error, timeout, and fallback telemetry."""
    return ai_gateway.get_provider_monitoring_snapshot()


# ── Phases 8 & 12: Automated Diagnostics, Incidents & Safe Recovery ──────────

@router.get("/diagnostics")
@router.get("/incidents")
async def admin_devops_incidents_list(
    category: str = Query("all", max_length=50),
    severity: str = Query("all", pattern="^(?i)(all|INFO|WARNING|ERROR|CRITICAL)$"),
    status_filter: str = Query("all", alias="status", pattern="^(?i)(all|open|active|resolved)$"),
    priority: str = Query("all", pattern="^(?i)(all|SEV-1|SEV-2|SEV-3|SEV-4)$"),
    search: str = Query("", max_length=150),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await list_diagnostics_and_incidents(
        db,
        category=category,
        severity=severity,
        status_filter=status_filter,
        priority=priority,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.patch("/diagnostics/{incident_id}/resolve")
@router.patch("/incidents/{incident_id}/resolve")
async def admin_devops_incident_resolve(
    incident_id: str,
    payload: IncidentResolvePayload = IncidentResolvePayload(),
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await resolve_incident(db, incident_id, note=payload.note)


@router.post("/incidents/{incident_id}/recover")
async def admin_devops_incident_recover(
    incident_id: str,
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Run a bounded, cooldown-protected safe application-level recovery check."""
    return await run_safe_recovery_check(db, incident_id)


# ── Phase 10: Deployment Monitoring & Manual Rollback Guide ──────────────────

@router.get("/deployment-status")
async def admin_devops_deployment_status(
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await get_deployment_status(db)


# ── Phase 11: Performance & Security Monitoring ──────────────────────────────

@router.get("/performance-security")
async def admin_devops_performance_security(
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await get_performance_and_security(db)


# ── Phase 13: Advanced DevOps Analytics & Consolidated Overview ──────────────

@router.get("/analytics")
async def admin_devops_analytics(
    time_range: str = Query("24h", alias="range", pattern="^(24h|7d|30d)$"),
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await get_devops_analytics(db, time_range=time_range)


@router.get("/overview")
async def admin_devops_overview(
    time_range: str = Query("24h", alias="range", pattern="^(24h|7d|30d)$"),
    _admin: dict = Depends(get_current_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await get_devops_overview(db, time_range=time_range)
