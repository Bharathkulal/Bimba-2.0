"""
backend/tests/test_devops_alerts.py
-----------------------------------
Targeted tests for Phase 4: DevOps Alerts & Messages:
  - Automatic alert creation from structured logs
  - Deduplication & cooldown anti-flooding
  - Severity classification (INFO, WARNING, ERROR, CRITICAL, RECOVERED)
  - Recovery detection & auto-resolution
  - Read / Mark all read / Resolve endpoints
  - Admin authorization enforcement (401 / 403 / 200)
  - Secret redaction in alert titles & messages
"""
from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.security import create_access_token, hash_password  # noqa: E402
from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from app.services.devops_alerts_service import (  # noqa: E402
    ALERT_COOLDOWN_SECONDS,
    maybe_trigger_alert_from_log,
    record_service_recovery,
)
from app.services.devops_logger import log_devops_event  # noqa: E402
from tests.test_phase7_e2e_and_security import FullPlatformDB  # noqa: E402
from tests.test_resume_platform import InMemoryCollection  # noqa: E402


class AlertsTestDB(FullPlatformDB):
    def __init__(self):
        super().__init__()
        self.devops_logs = InMemoryCollection()
        self.devops_alerts = InMemoryCollection()


async def _seed_user(db: AlertsTestDB, email: str, role: str, is_platform_admin: bool = False):
    res = await db.users.insert_one({
        "full_name": f"{role.title()} User",
        "email": email,
        "hashed_password": hash_password("StrongPass#2026"),
        "role": role,
        "is_platform_admin": is_platform_admin,
        "is_active": True,
        "created_at": datetime.now(timezone.utc),
    })
    return create_access_token({"sub": str(res.inserted_id), "role": role})


@pytest.mark.asyncio
async def test_alert_creation_dedupe_cooldown_and_sanitization():
    db = AlertsTestDB()

    # Non-actionable INFO log does NOT create an alert
    info_doc = await log_devops_event(
        db, severity="INFO", module="api", event_code="ROUTINE_OK", message="All good"
    )
    assert info_doc is not None
    assert await db.devops_alerts.count_documents({}) == 0

    # ERROR log with secret creates sanitized ERROR alert
    err1 = await log_devops_event(
        db,
        severity="ERROR",
        module="ai_gateway",
        event_code="AI_GATEWAY_EXHAUSTED",
        message="Failed with Bearer secret_token_123 " + "mongodb+" + "srv://u:pw@host/db alice@test.edu",
    )
    assert err1 is not None
    assert await db.devops_alerts.count_documents({}) == 1
    stored = await db.devops_alerts.find_one({"service": "ai_gateway"})
    assert stored["severity"] == "ERROR"
    assert stored["occurrence_count"] == 1
    assert "secret_token_123" not in stored["message"]
    assert "pw@host" not in stored["message"]
    assert "alice@test.edu" not in stored["message"]

    # Mark read and trigger duplicate within cooldown -> stays read, increments count
    await db.devops_alerts.update_one({"id": stored["id"]}, {"$set": {"is_read": True}})
    await maybe_trigger_alert_from_log(
        db,
        {
            "severity": "ERROR",
            "module": "ai_gateway",
            "event_code": "AI_GATEWAY_EXHAUSTED",
            "message": "Still failing",
        },
    )
    assert await db.devops_alerts.count_documents({}) == 1
    stored2 = await db.devops_alerts.find_one({"id": stored["id"]})
    assert stored2["occurrence_count"] == 2
    assert stored2["is_read"] is True

    # Simulate cooldown expiry -> re-flags unread on recurring ERROR/CRITICAL
    expired = datetime.now(timezone.utc) - timedelta(seconds=ALERT_COOLDOWN_SECONDS + 10)
    await db.devops_alerts.update_one({"id": stored["id"]}, {"$set": {"last_seen_at": expired}})
    await maybe_trigger_alert_from_log(
        db,
        {
            "severity": "CRITICAL",
            "module": "ai_gateway",
            "event_code": "AI_GATEWAY_EXHAUSTED",
            "message": "Critical outage",
        },
    )
    stored3 = await db.devops_alerts.find_one({"id": stored["id"]})
    assert stored3["occurrence_count"] == 3
    assert stored3["severity"] == "CRITICAL"
    assert stored3["is_read"] is False


@pytest.mark.asyncio
async def test_service_recovery_resolves_active_and_records_recovered_message():
    db = AlertsTestDB()
    await log_devops_event(
        db,
        severity="ERROR",
        module="mongodb",
        event_code="DB_PRIMARY_CONNECT_FAILED",
        message="Atlas unreachable",
    )
    assert await db.devops_alerts.count_documents({"status": "active"}) == 1

    changed = await record_service_recovery(
        db, service="mongodb", message="MongoDB Atlas reconnected."
    )
    assert changed is True
    active = await db.devops_alerts.count_documents({"service": "mongodb", "status": "active"})
    assert active == 0
    rec = await db.devops_alerts.find_one({"service": "mongodb", "severity": "RECOVERED"})
    assert rec is not None
    assert rec["status"] == "resolved"

    # Calling recovery again with no active alerts does NOT spam
    changed_again = await record_service_recovery(db, service="mongodb")
    assert changed_again is False


@pytest.mark.asyncio
async def test_alerts_admin_auth_filters_read_and_resolve_endpoints():
    db = AlertsTestDB()
    student_tok = await _seed_user(db, "stu@alerts.test", "student")
    officer_tok = await _seed_user(db, "tpo@alerts.test", "placement_officer", is_platform_admin=False)
    admin_tok = await _seed_user(db, "adm@alerts.test", "admin", is_platform_admin=True)

    await log_devops_event(
        db, severity="WARNING", module="cloudinary", event_code="CLOUDINARY_UPLOAD_FAILED", message="Upload error"
    )
    await log_devops_event(
        db, severity="ERROR", module="ats", event_code="ATS_ANALYSIS_FAILED", message="ATS crash"
    )

    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Unauthorized rejected
            assert (await client.get("/api/admin/devops/alerts")).status_code in (401, 403)
            assert (
                await client.get("/api/admin/devops/alerts", headers={"Authorization": f"Bearer {student_tok}"})
            ).status_code == 403
            assert (
                await client.get("/api/admin/devops/alerts", headers={"Authorization": f"Bearer {officer_tok}"})
            ).status_code == 403

            headers = {"Authorization": f"Bearer {admin_tok}"}
            # Unread count
            r_cnt = await client.get("/api/admin/devops/alerts/unread-count", headers=headers)
            assert r_cnt.status_code == 200
            assert r_cnt.json()["unread_count"] == 2
            assert r_cnt.json()["active_count"] == 2

            # List & severity filter
            r_all = await client.get("/api/admin/devops/alerts", headers=headers)
            assert r_all.status_code == 200
            assert r_all.json()["total"] == 2
            first_id = r_all.json()["items"][0]["id"]

            r_warn = await client.get("/api/admin/devops/alerts?severity=WARNING", headers=headers)
            assert r_warn.json()["total"] == 1
            assert r_warn.json()["items"][0]["service"] == "cloudinary"

            # Mark one read
            r_rd = await client.patch(f"/api/admin/devops/alerts/{first_id}/read", headers=headers)
            assert r_rd.status_code == 200
            assert r_rd.json()["is_read"] is True
            assert (await client.get("/api/admin/devops/alerts/unread-count", headers=headers)).json()["unread_count"] == 1

            # Mark all read
            r_all_rd = await client.patch("/api/admin/devops/alerts/read-all", headers=headers)
            assert r_all_rd.status_code == 200
            assert r_all_rd.json()["marked_read"] == 1
            assert (await client.get("/api/admin/devops/alerts/unread-count", headers=headers)).json()["unread_count"] == 0

            # Resolve one alert
            r_res = await client.patch(f"/api/admin/devops/alerts/{first_id}/resolve", headers=headers)
            assert r_res.status_code == 200
            assert r_res.json()["status"] == "resolved"
            assert r_res.json()["resolved_at"] is not None

            # 404 on unknown alert
            assert (
                await client.patch("/api/admin/devops/alerts/alt_missing/read", headers=headers)
            ).status_code == 404
    finally:
        app.dependency_overrides.clear()
