"""
app/api/v1/endpoints/admin_devops.py
------------------------------------
Protected Admin API endpoints for the DevOps Command Center (Phase 2: System Logs).
Enforces `get_current_admin` on the backend.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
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
from app.services.devops_alerts_service import (
    get_unread_alerts_count,
    list_devops_alerts,
    mark_alert_read,
    mark_all_alerts_read,
    resolve_alert,
)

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
