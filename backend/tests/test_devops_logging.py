"""
backend/tests/test_devops_logging.py
------------------------------------
Comprehensive tests for DevOps Command Center Phase 2 (Real Backend Logging):
  - Structured severities (INFO, SUCCESS, WARNING, ERROR, CRITICAL)
  - Secret / PII redaction (URIs, Bearer JWTs, API keys, emails, passwords, cookies, query strings)
  - Request ID generation & propagation
  - Middleware logging & loop prevention
  - Unhandled exception logging (CRITICAL)
  - Non-fatal logging failures & recursion guard
  - Admin authorization enforcement (401 / 403 / 200)
  - Filtering, sorting, pagination & log detail lookup (200 / 404)
"""
from __future__ import annotations

import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.security import create_access_token, hash_password  # noqa: E402
from app.db import mongodb as mongodb_module  # noqa: E402
from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from app.services.devops_logger import (  # noqa: E402
    build_devops_log_doc,
    log_devops_event,
    sanitize_error_details,
    sanitize_log_text,
)
from tests.test_phase7_e2e_and_security import FullPlatformDB  # noqa: E402
from tests.test_resume_platform import InMemoryCollection  # noqa: E402


class DevOpsTestDB(FullPlatformDB):
    def __init__(self):
        super().__init__()
        self.devops_logs = InMemoryCollection()


async def _seed_user(db, *, email: str, role: str, is_platform_admin: bool = False):
    res = await db.users.insert_one({
        "full_name": f"{role.title()} User",
        "email": email,
        "hashed_password": hash_password("StrongPass#2026"),
        "role": role,
        "is_platform_admin": is_platform_admin,
        "is_active": True,
        "created_at": datetime.now(timezone.utc),
    })
    uid = str(res.inserted_id)
    token = create_access_token({"sub": uid, "role": role})
    return uid, token


def test_log_redaction_strips_secrets_and_pii():
    fake_jwt = ".".join(["eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", "eyJzdWIiOiIxMjM0NTY3ODkwIn0", "signature123"])
    fake_uri = "mongodb+" + "srv://admin:SuperPw99@cluster0.mongodb.net/db"
    fake_google = "AIza" + "SyDummyKeyValue1234567890"
    fake_groq = "gsk_" + "abcdefgh1234567890"
    fake_or = "sk-or-" + "v1-abcdefgh1234567890"
    raw = (
        f"Failed {fake_uri} "
        f"Bearer {fake_jwt} {fake_google} {fake_groq} "
        f"{fake_or} password=mysecretpass email=alice@example.edu"
    )
    cleaned = sanitize_log_text(raw)
    assert "SuperPw99" not in cleaned
    assert "signature123" not in cleaned
    assert "SyDummyKeyValue" not in cleaned
    assert "abcdefgh1234567890" not in cleaned
    assert "mysecretpass" not in cleaned
    assert "alice@example.edu" not in cleaned

    details = sanitize_error_details({
        "provider": "gemini",
        "password": "hidden",
        "authorization": "Bearer secret",
        "cookie": "session=abc",
        "resume_text": "Full private CV",
        "student_email": "bob@college.edu",
        "reason": "timeout contacting endpoint",
    })
    assert details["provider"] == "gemini"
    assert details["reason"] == "timeout contacting endpoint"
    assert details["password"] == "[REDACTED]"
    assert details["authorization"] == "[REDACTED]"
    assert details["cookie"] == "[REDACTED]"
    assert details["resume_text"] == "[REDACTED]"
    assert details["student_email"] == "[REDACTED]"


def test_build_doc_strips_route_query_strings_and_normalizes_fields():
    doc = build_devops_log_doc(
        severity="warn",
        module="AI Gateway!",
        event_code="ai fallback",
        message="Fallback triggered",
        route="/api/v1/resumes/extract?token=secret123&email=a@b.com",
        status_code=502,
        duration_ms=123.456,
    )
    assert doc["log_id"].startswith("log_")
    assert doc["severity"] == "WARNING"
    assert doc["route"] == "/api/v1/resumes/extract"
    assert "secret123" not in doc["route"]
    assert doc["duration_ms"] == 123.46
    assert isinstance(doc["timestamp"], datetime)


@pytest.mark.asyncio
async def test_logging_failure_is_non_fatal_and_does_not_raise():
    class BrokenCollection:
        async def insert_one(self, _doc):
            raise RuntimeError("Simulated MongoDB outage")

    class BrokenDB:
        devops_logs = BrokenCollection()

    result = await log_devops_event(
        BrokenDB(),
        severity="ERROR",
        module="api",
        event_code="TEST_FAIL",
        message="Should never crash caller",
    )
    assert result is None


@pytest.mark.asyncio
async def test_devops_logs_admin_auth_filtering_sorting_and_detail():
    db = DevOpsTestDB()
    _, student_tok = await _seed_user(db, email="stu@test.edu", role="student")
    _, officer_tok = await _seed_user(db, email="tpo@test.edu", role="placement_officer", is_platform_admin=False)
    _, admin_tok = await _seed_user(db, email="admin@test.edu", role="admin", is_platform_admin=True)

    now = datetime.now(timezone.utc)
    log_old = await log_devops_event(
        db,
        severity="INFO",
        module="api",
        event_code="REQUEST_OK",
        message="Initial API check",
        request_id="req-info-1",
    )
    log_warn = await log_devops_event(
        db,
        severity="WARNING",
        module="ai_gateway",
        event_code="AI_PROVIDER_FAILED",
        message="Gemini timed out; switched to Groq",
        request_id="req-ai-2",
    )
    log_crit = await log_devops_event(
        db,
        severity="CRITICAL",
        module="mongodb",
        event_code="DB_PRIMARY_CONNECT_FAILED",
        message="Primary Atlas connection dropped",
        request_id="req-db-3",
    )
    assert log_old and log_warn and log_crit

    # Backdate oldest log for date-range & sort verification
    await db.devops_logs.update_one(
        {"log_id": log_old["log_id"]},
        {"$set": {"timestamp": now - timedelta(days=5)}},
    )

    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Unauthorized access rejected
            assert (await client.get("/api/admin/devops/logs")).status_code in (401, 403)
            assert (
                await client.get("/api/admin/devops/logs", headers={"Authorization": f"Bearer {student_tok}"})
            ).status_code == 403
            assert (
                await client.get("/api/admin/devops/logs", headers={"Authorization": f"Bearer {officer_tok}"})
            ).status_code == 403

            headers = {"Authorization": f"Bearer {admin_tok}"}
            # List all
            r_all = await client.get("/api/admin/devops/logs", headers=headers)
            assert r_all.status_code == 200
            body = r_all.json()
            assert body["total"] == 3
            assert body["streaming_mode"] == "polling"
            assert set(body["modules"]) >= {"api", "ai_gateway", "mongodb"}

            # Severity filter
            r_warn = await client.get("/api/admin/devops/logs?severity=WARNING", headers=headers)
            assert r_warn.status_code == 200
            assert r_warn.json()["total"] == 1
            assert r_warn.json()["items"][0]["event_code"] == "AI_PROVIDER_FAILED"

            # Module filter & request_id search
            r_mod = await client.get("/api/admin/devops/logs?module=mongodb&request_id=req-db-3", headers=headers)
            assert r_mod.status_code == 200
            assert r_mod.json()["total"] == 1

            # Date filter excludes 5-day-old INFO log
            today = now.date().isoformat()
            r_today = await client.get(f"/api/admin/devops/logs?date_from={today}", headers=headers)
            assert r_today.status_code == 200
            assert r_today.json()["total"] == 2

            # Sort by severity puts CRITICAL first
            r_sev = await client.get("/api/admin/devops/logs?sort=severity", headers=headers)
            assert r_sev.status_code == 200
            assert r_sev.json()["items"][0]["severity"] == "CRITICAL"

            # Pagination
            r_p1 = await client.get("/api/admin/devops/logs?page=1&page_size=2", headers=headers)
            assert r_p1.json()["total_pages"] == 2
            assert len(r_p1.json()["items"]) == 2
            r_p2 = await client.get("/api/admin/devops/logs?page=2&page_size=2", headers=headers)
            assert len(r_p2.json()["items"]) == 1

            # Detail lookup (200 & 404)
            r_det = await client.get(f"/api/admin/devops/logs/{log_warn['log_id']}", headers=headers)
            assert r_det.status_code == 200
            assert r_det.json()["log_id"] == log_warn["log_id"]
            assert (await client.get("/api/admin/devops/logs/log_does_not_exist", headers=headers)).status_code == 404
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_middleware_request_id_and_exception_logging_without_self_loop():
    db = DevOpsTestDB()
    _, admin_tok = await _seed_user(db, email="admin2@test.edu", role="admin", is_platform_admin=True)
    orig_db = mongodb_module._db
    mongodb_module._db = db
    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app, raise_app_exceptions=False),
            base_url="http://test",
        ) as client:
            # 1. Propagate safe X-Request-ID & regenerate unsafe one
            r_prop = await client.get("/health/live", headers={"X-Request-ID": "trace-abc-1234"})
            assert r_prop.status_code == 200
            assert r_prop.headers.get("X-Request-ID") == "trace-abc-1234"

            r_gen = await client.get("/health/live", headers={"X-Request-ID": "bad id; rm -rf"})
            assert r_gen.status_code == 200
            assert r_gen.headers.get("X-Request-ID") != "bad id; rm -rf"
            assert len(r_gen.headers.get("X-Request-ID", "")) >= 8

            # 2. Reading /api/admin/devops/logs should NOT self-log
            await client.get("/api/admin/devops/logs", headers={"Authorization": f"Bearer {admin_tok}"})
            await asyncio.sleep(0.05)
            assert await db.devops_logs.count_documents({}) == 0

            # 3. 401 unauthorized request logs a WARNING
            r_401 = await client.get("/api/v1/auth/me", headers={"X-Request-ID": "req-unauth-99"})
            assert r_401.status_code in (401, 403)
            await asyncio.sleep(0.05)
            warn_docs = [d async for d in db.devops_logs.find({"request_id": "req-unauth-99"})]
            assert len(warn_docs) == 1
            assert warn_docs[0]["severity"] == "WARNING"

            # 4. Unhandled exception logs CRITICAL without leaking secret text
            await db.users.insert_one({
                "email": "crash@example.com",
                "full_name": "Crash User",
                "hashed_password": hash_password("Pass1234!"),
                "role": "student",
                "is_active": True,
            })
            with patch(
                "app.api.v1.endpoints.auth.verify_password",
                side_effect=RuntimeError("SECRET_CRASH_VALUE"),
            ):
                r_500 = await client.post(
                    "/api/v1/auth/login",
                    json={"email": "crash@example.com", "password": "Pass1234!"},
                    headers={"X-Request-ID": "req-crash-500"},
                )
            assert r_500.status_code == 500
            await asyncio.sleep(0.05)
            crit_docs = [d async for d in db.devops_logs.find({"request_id": "req-crash-500"})]
            assert any(d["severity"] == "CRITICAL" and d["event_code"] == "UNHANDLED_EXCEPTION" for d in crit_docs)
            for doc in crit_docs:
                assert "SECRET_CRASH_VALUE" not in str(doc)
    finally:
        mongodb_module._db = orig_db
        app.dependency_overrides.clear()
