"""
backend/tests/test_phase5_foundation.py
---------------------------------------
Phase 5: Automated Backend Testing Foundation — fills targeted coverage gaps
without duplicating existing suites or touching production DB / real AI APIs.

Markers: auth, resume, ai, devops, integration.
"""
from __future__ import annotations

import asyncio
import sys
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import settings  # noqa: E402
from app.db import mongodb as mongodb_module  # noqa: E402
from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from app.services.ai_service import (  # noqa: E402
    AIGateway,
    AIGatewayResult,
    AIGatewayUnavailableError,
    sanitize_ai_error,
)
from tests.test_phase7_e2e_and_security import FullPlatformDB  # noqa: E402
from tests.test_resume_platform import InMemoryCollection  # noqa: E402


class Phase5TestDB(FullPlatformDB):
    def __init__(self):
        super().__init__()
        self.user_sessions = InMemoryCollection()
        self.admin_activity_logs = InMemoryCollection()
        self.admin_settings = InMemoryCollection()
        self.placement_login_activity = InMemoryCollection()
        self.devops_logs = InMemoryCollection()
        self.devops_alerts = InMemoryCollection()


# ── AI Gateway Unit Tests (Zero Real API Calls) ──────────────────────────────

@pytest.mark.ai
@pytest.mark.asyncio
async def test_ai_gateway_success_stops_at_first_provider_and_hides_keys():
    gw = AIGateway(timeout_seconds=5.0)
    gemini_mock = AsyncMock(
        return_value=AIGatewayResult(text='{"ok": true}', provider="gemini", model="gemini-2.5-flash", latency_ms=42)
    )
    groq_mock = AsyncMock()
    openrouter_mock = AsyncMock()

    with patch.object(gw, "_call_gemini", gemini_mock), \
         patch.object(gw, "_call_groq", groq_mock), \
         patch.object(gw, "_call_openrouter", openrouter_mock):
        res = await gw.generate("sys", "user", expect_json=True)

    assert res.provider == "gemini"
    assert res.attempts == [{"provider": "gemini", "status": "success"}]
    groq_mock.assert_not_called()
    openrouter_mock.assert_not_called()

    configured = gw.get_configured_providers()
    assert [p["id"] for p in configured] == ["gemini", "groq", "openrouter"]
    for p in configured:
        assert "api_key" not in p
        assert isinstance(p["configured"], bool)


@pytest.mark.ai
@pytest.mark.asyncio
async def test_ai_gateway_timeout_falls_back_gemini_to_groq():
    gw = AIGateway(timeout_seconds=5.0)
    call_order: list[str] = []

    async def fail_gemini(*_args, **_kwargs):
        call_order.append("gemini")
        raise asyncio.TimeoutError("Gemini timed out after 5s")

    async def ok_groq(*_args, **_kwargs):
        call_order.append("groq")
        return AIGatewayResult(text='{"ok": true}', provider="groq", model="openai/gpt-oss-120b", latency_ms=80)

    openrouter_mock = AsyncMock()
    with patch.object(gw, "_call_gemini", side_effect=fail_gemini), \
         patch.object(gw, "_call_groq", side_effect=ok_groq), \
         patch.object(gw, "_call_openrouter", openrouter_mock):
        res = await gw.generate("sys", "user", expect_json=True)

    assert call_order == ["gemini", "groq"]
    assert res.provider == "groq"
    assert res.attempts[0]["status"] == "failed"
    assert res.attempts[1]["status"] == "success"
    openrouter_mock.assert_not_called()


@pytest.mark.ai
@pytest.mark.asyncio
async def test_ai_gateway_full_fallback_to_openrouter_and_all_fail_redacts_keys():
    gw = AIGateway(timeout_seconds=5.0)
    fake_gem_key = "AIza" + "SyFakeSecretKey1234567890"
    fake_groq_key = "gsk_" + "FakeGroqSecretKey1234567890"
    fake_or_key = "sk-or-" + "v1-FakeOpenRouterKey123456"

    # Case 1: Gemini + Groq fail -> OpenRouter succeeds
    with patch.object(gw, "_call_gemini", AsyncMock(side_effect=RuntimeError(f"bad key {fake_gem_key}"))), \
         patch.object(gw, "_call_groq", AsyncMock(side_effect=RuntimeError(f"429 {fake_groq_key}"))), \
         patch.object(
             gw,
             "_call_openrouter",
             AsyncMock(return_value=AIGatewayResult(text="hello", provider="openrouter", model="openrouter/free", latency_ms=110)),
         ):
        res = await gw.generate("sys", "user", expect_json=False)
    assert res.provider == "openrouter"
    assert [a["provider"] for a in res.attempts] == ["gemini", "groq", "openrouter"]
    for att in res.attempts:
        assert fake_gem_key not in str(att)
        assert fake_groq_key not in str(att)

    # Case 2: All 3 fail -> raises AIGatewayUnavailableError without leaking keys
    with patch.object(gw, "_call_gemini", AsyncMock(side_effect=RuntimeError(f"?key={fake_gem_key}"))), \
         patch.object(gw, "_call_groq", AsyncMock(side_effect=RuntimeError(f"Bearer {fake_groq_key}"))), \
         patch.object(gw, "_call_openrouter", AsyncMock(side_effect=RuntimeError(f"err {fake_or_key}"))):
        with pytest.raises(AIGatewayUnavailableError) as exc_info:
            await gw.generate("sys", "user", expect_json=False)

    err_text = str(exc_info.value) + str(exc_info.value.attempts)
    assert fake_gem_key not in err_text
    assert fake_groq_key not in err_text
    assert fake_or_key not in err_text
    assert "REDACTED" in sanitize_ai_error(f"Bearer {fake_groq_key}")


# ── Auth Lifecycle Integration Test ──────────────────────────────────────────

@pytest.mark.auth
@pytest.mark.integration
@pytest.mark.asyncio
async def test_auth_register_duplicate_login_me_logout_revokes_session():
    db = Phase5TestDB()
    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Register
            r_reg = await client.post(
                "/api/v1/auth/register",
                json={"full_name": "Test Student", "email": "p5.student@test.edu", "password": "StrongPass#2026"},
            )
            assert r_reg.status_code == 201
            reg_token = r_reg.json()["access_token"]

            # Duplicate email -> 409 Conflict
            r_dup = await client.post(
                "/api/v1/auth/register",
                json={"full_name": "Dup Student", "email": "p5.student@test.edu", "password": "StrongPass#2026"},
            )
            assert r_dup.status_code == 409

            # Login
            r_login = await client.post(
                "/api/v1/auth/login",
                json={"email": "p5.student@test.edu", "password": "StrongPass#2026"},
            )
            assert r_login.status_code == 200
            token = r_login.json()["access_token"]
            headers = {"Authorization": f"Bearer {token}"}

            # /me returns profile without hashed_password
            r_me = await client.get("/api/v1/auth/me", headers=headers)
            assert r_me.status_code == 200
            assert r_me.json()["email"] == "p5.student@test.edu"
            assert "hashed_password" not in r_me.json()

            # Logout revokes session -> subsequent /me returns 401
            r_out = await client.post("/api/v1/auth/logout", headers=headers)
            assert r_out.status_code == 200
            r_after = await client.get("/api/v1/auth/me", headers=headers)
            assert r_after.status_code == 401

            # Earlier session token remains unaffected
            assert (
                await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {reg_token}"})
            ).status_code == 200
    finally:
        app.dependency_overrides.clear()


# ── Resume Upload Validation Tests ───────────────────────────────────────────

@pytest.mark.resume
@pytest.mark.asyncio
async def test_resume_extract_rejects_unsupported_extension_and_oversized_file():
    db = Phase5TestDB()
    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_reg = await client.post(
                "/api/v1/auth/register",
                json={"full_name": "Resume Tester", "email": "p5.resume@test.edu", "password": "StrongPass#2026"},
            )
            headers = {"Authorization": f"Bearer {r_reg.json()['access_token']}"}

            # Unsupported extension (.exe)
            r_bad_ext = await client.post(
                "/api/v1/resumes/extract",
                headers=headers,
                files={"file": ("malware.exe", b"MZ\x90\x00", "application/octet-stream")},
            )
            assert r_bad_ext.status_code == 400

            # Oversized PDF (> 10 MB)
            oversized = b"%PDF-1.4\n" + (b"0" * (10 * 1024 * 1024 + 1024))
            r_big = await client.post(
                "/api/v1/resumes/extract",
                headers=headers,
                files={"file": ("huge.pdf", oversized, "application/pdf")},
            )
            assert r_big.status_code == 400
    finally:
        app.dependency_overrides.clear()


# ── DevOps Health Monitoring Smoke Check ─────────────────────────────────────

@pytest.mark.devops
@pytest.mark.asyncio
async def test_health_endpoint_returns_booleans_without_exposing_secrets():
    db = Phase5TestDB()
    orig_db = mongodb_module._db
    mongodb_module._db = db
    app.dependency_overrides[get_database] = lambda: db
    fake_gem_leak = "AIza" + "SySecretMustNotLeak1234567890"
    try:
        with patch.object(settings, "GEMINI_API_KEY", fake_gem_leak):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                r = await client.get("/api/v1/health")
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "healthy"
        assert body["database"] == "connected"
        assert body["services"]["ai_gemini"] is True
        assert fake_gem_leak not in r.text
    finally:
        mongodb_module._db = orig_db
        app.dependency_overrides.clear()
