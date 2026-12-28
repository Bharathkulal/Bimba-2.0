"""
app/schemas/admin_devops.py
---------------------------
Pydantic response schemas for DevOps Command Center Phase 2 (System Logs API).
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class DevOpsLogItem(BaseModel):
    log_id: str
    timestamp: str
    severity: str
    module: str
    event_code: str
    message: str
    request_id: str
    http_method: Optional[str] = None
    route: Optional[str] = None
    status_code: Optional[int] = None
    duration_ms: Optional[float] = None
    environment: str = "production"
    error_details: Optional[Dict[str, Any]] = None
    incident_id: Optional[str] = None


class DevOpsLogsListResponse(BaseModel):
    items: List[DevOpsLogItem] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
    total_pages: int = 1
    modules: List[str] = Field(default_factory=list)
    retention_days: int = 30
    streaming_mode: str = "polling"


class DevOpsAlertItem(BaseModel):
    id: str
    title: str
    message: str
    severity: str
    service: str
    status: str = "active"
    created_at: str
    last_seen_at: str
    occurrence_count: int = 1
    is_read: bool = False
    resolved_at: Optional[str] = None


class DevOpsAlertsListResponse(BaseModel):
    items: List[DevOpsAlertItem] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
    total_pages: int = 1
    unread_count: int = 0
    active_count: int = 0
    critical_active_count: int = 0
    resolved_count: int = 0


class DevOpsAlertsUnreadResponse(BaseModel):
    unread_count: int = 0
    active_count: int = 0
    critical_active_count: int = 0
