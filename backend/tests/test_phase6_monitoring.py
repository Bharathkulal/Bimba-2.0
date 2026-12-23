"""
backend/tests/test_phase6_monitoring.py
---------------------------------------
Tests for Phase 6 Monitoring & Logging:
  - Secret redaction (MongoDB URIs, Bearer JWTs, password/api_key assignments, provider key formats)
  - `/health/live` zero-DB liveness probe
  - `/health/ready` returns 200 when DB is reachable and 503 when unreachable
  - `/api/v1/health` preserves backward compatibility and includes uptime_seconds + error_summary
  - `X-Request-ID` propagation and `X-Process-Time-Ms` response header
  - `/api/admin/monitoring/metrics` enforces admin authorization and returns sanitized metrics
"""
from __future__ import annotations

import json
import logging
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.observability import (  # noqa: E402
    JsonLogFormatter,
    MetricsCollector,
    redact_sensitive,
    sanitize_request_id,
)
from app.core.security import create_access_token  # noqa: E402
from app.db import mongodb as mongodb_module  # noqa: E402
from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from tests.test_phase7_e2e_and_security import FullPlatformDB  # noqa: E402


def test_secret_redaction_and_json_formatter():
    raw = (
        "Failed connecting mongodb+srv://alice:TopSecret123@cluster0.mongodb.net/bimba_ai "
        "Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig "
        "password=MyRealPassword api_key=AIzaSyDummyKeyForTest1234567890 "
        "gsk_1234567890abcdef1234 sk-or-v1-1234567890abcdef1234"
    )
    cleaned = redact_sensitive(raw)
    assert "TopSecret123" not in cleaned
    assert "eyJhbGciOiJIUzI1NiJ9" not in cleaned
    assert "MyRealPassword" not in cleaned
    assert "AIzaSyDummyKeyForTest1234567890" not in cleaned
    assert "gsk_1234567890abcdef1234" not in cleaned
    assert "sk-or-v1-1234567890abcdef1234" not in cleaned

    record = logging.LogRecord(
        name="app.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg=raw,
        args=(),
        exc_info=None,
    )
    record.request_id = "req-1234"
    record.status_code = 200
    parsed = json.loads(JsonLogFormatter().format(record))
    assert parsed["request_id"] == "req-1234"
    assert parsed["status_code"] == 200
    assert "TopSecret123" not in parsed["message"]


def test_request_id_sanitization():
    assert sanitize_request_id("trace-abc_123") == "trace-abc_123"
    generated = sanitize_request_id("bad id\nwith\ninjection")
    assert "\n" not in generated and len(generated) == 16


def test_metrics_collector_latency_and_alert_levels():
    mc = MetricsCollector()
    mc.record_request("GET", "/health/live", 200, 1.0, "r0")
    assert mc.total_requests == 0  # liveness probes excluded

    for i in range(10):
        mc.record_request("GET", "/api/v1/resumes/", 200, 100.0 + i * 10, f"ok-{i}")
    assert mc.error_summary()["alert_level"] == "ok"

    for i in range(3):
        mc.record_request("POST", "/api/v1/auth/login", 500, 2500.0, f"err-{i}")
    snap = mc.snapshot()
    assert snap["total_requests"] == 13
    assert snap["status_counts"]["5xx"] == 3
    assert snap["latency_ms"]["slow_requests"] == 3
    assert snap["alert_level"] == "warning"
    assert snap["recent_errors"][0]["request_id"] == "err-2"


@pytest.mark.asyncio
async def test_liveness_readiness_and_request_headers():
    db = FullPlatformDB()
    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            live = await client.get("/api/v1/health/live", headers={"X-Request-ID": "live-probe-01"})
            assert live.status_code == 200
            assert live.json()["status"] == "alive"
            assert live.headers.get("X-Request-ID") == "live-probe-01"
            assert "X-Process-Time-Ms" in live.headers

            ready = await client.get("/api/v1/health/ready")
            assert ready.status_code == 200
            assert ready.json()["status"] == "ready"
            assert ready.json()["database"] == "connected"

            health = await client.get("/api/v1/health")
            assert health.status_code == 200
            body = health.json()
            assert body["status"] == "healthy"
            assert "uptime_seconds" in body
            assert "error_summary" in body
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_readiness_returns_503_when_db_offline():
    app.dependency_overrides.clear()
    orig_db = mongodb_module._db
    orig_err = mongodb_module._last_error_code
    mongodb_module._db = None
    mongodb_module._last_error_code = "connection_timeout"
    try:
        with patch("app.main.ensure_connected", new=AsyncMock(return_value=False)):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                ready = await client.get("/api/v1/health/ready")
                assert ready.status_code == 503
                assert ready.json()["status"] == "not_ready"
                assert ready.json()["database_error"] == "connection_timeout"
    finally:
        mongodb_module._db = orig_db
        mongodb_module._last_error_code = orig_err


@pytest.mark.asyncio
async def test_admin_monitoring_metrics_auth_guards():
    db = FullPlatformDB()
    stu_ins = await db.users.insert_one({
        "email": "student-mon@example.com",
        "full_name": "Student Mon",
        "role": "student",
        "is_active": True,
    })
    adm_ins = await db.users.insert_one({
        "email": "admin-mon@example.com",
        "full_name": "Admin Mon",
        "role": "admin",
        "is_active": True,
    })
    stu_tok = create_access_token({"sub": str(stu_ins.inserted_id), "role": "student"})
    adm_tok = create_access_token({"sub": str(adm_ins.inserted_id), "role": "admin"})

    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_unauth = await client.get("/api/admin/monitoring/metrics")
            assert r_unauth.status_code in (401, 403)

            r_stu = await client.get(
                "/api/admin/monitoring/metrics",
                headers={"Authorization": f"Bearer {stu_tok}"},
            )
            assert r_stu.status_code == 403

            r_adm = await client.get(
                "/api/admin/monitoring/metrics",
                headers={"Authorization": f"Bearer {adm_tok}"},
            )
            assert r_adm.status_code == 200
            data = r_adm.json()
            assert "uptime_seconds" in data
            assert "latency_ms" in data
            assert "status_counts" in data
            assert "recent_errors" in data
    finally:
        app.dependency_overrides.clear()
