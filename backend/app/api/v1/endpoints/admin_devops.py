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
from app.schemas.admin_devops import DevOpsLogItem, DevOpsLogsListResponse
from app.services.admin_devops_service import get_devops_log_detail, list_devops_logs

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
