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
