"""
backend/tests/test_phase4_infra_and_errors.py
---------------------------------------------
Targeted infrastructure & edge-case tests complementing the existing 19 suites:
  - JWT creation/validation edge cases (expired, tampered, wrong secret, missing sub, malformed header)
  - Database offline resilience (`get_database` returns clean 503 with safe error category, no secrets)
  - `/api/v1/health` degraded mode returns HTTP 200 without crashing when DB is unavailable
  - FastAPI request validation errors (422) on malformed auth payloads
  - Unhandled exception handler hides internal stack traces
"""
from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import jwt
import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import settings  # noqa: E402
from app.core.security import (  # noqa: E402
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.db import mongodb as mongodb_module  # noqa: E402
from app.db.mongodb import _classify_mongo_error, get_database  # noqa: E402
from app.main import app  # noqa: E402
from tests.test_phase7_e2e_and_security import FullPlatformDB  # noqa: E402


# ── Password & JWT Security Edge Cases ───────────────────────────────────────

def test_password_hash_verify_edge_cases():
    pw = "StrongTestPass#2026"
    hashed = hash_password(pw)
    assert hashed != pw
    assert hashed.startswith("$2")
    assert verify_password(pw, hashed) is True
    assert verify_password("WrongPass#2026", hashed) is False
    assert verify_password("", hashed) is False
    assert verify_password(pw, "") is False
    assert verify_password(pw, "not-a-valid-bcrypt-hash") is False


def test_jwt_validation_edge_cases():
    # Valid token round-trip
    valid = create_access_token({"sub": "user-123", "role": "student"})
    decoded = decode_access_token(valid)
    assert decoded is not None
    assert decoded["sub"] == "user-123"
    assert decoded["role"] == "student"

    # Expired token rejected
    expired = create_access_token({"sub": "user-123"}, expires_delta=timedelta(seconds=-10))
    assert decode_access_token(expired) is None

    # Wrong signing secret rejected
    forged = jwt.encode(
        {"sub": "admin-999", "role": "admin", "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
        "completely-wrong-signing-secret-key-123456",
        algorithm=settings.ALGORITHM,
    )
    assert decode_access_token(forged) is None

    # Tampered payload rejected
    parts = valid.split(".")
    tampered = f"{parts[0]}.{parts[1][:-2]}aa.{parts[2]}"
    assert decode_access_token(tampered) is None

    # Garbage token rejected
    assert decode_access_token("not.a.jwt") is None


def test_mongo_error_classification_never_leaks_secrets():
    secret_uri = "mongodb+srv://alice:SuperSecretPw123@cluster0.example.mongodb.net/"
    cases = [
        (RuntimeError(f"bad auth authentication failed for {secret_uri}"), "authentication_failed"),
        (RuntimeError(f"SSL handshake failed TLSV1_ALERT_INTERNAL_ERROR {secret_uri}"), "ip_not_whitelisted_or_tls_error"),
        (RuntimeError(f"NXDOMAIN resolution failed for {secret_uri}"), "invalid_uri_or_dns"),
        (TimeoutError(f"connection timed out to {secret_uri}"), "connection_timeout"),
        (ConnectionRefusedError(f"connection refused {secret_uri}"), "connection_refused"),
    ]
    for exc, expected in cases:
        classified = _classify_mongo_error(exc)
        assert classified == expected
        assert "SuperSecretPw123" not in classified
        assert "alice" not in classified


# ── HTTP Error Handling & Offline DB Resilience ──────────────────────────────

@pytest.mark.asyncio
async def test_auth_rejects_malformed_and_expired_bearer_tokens():
    db = FullPlatformDB()
    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Missing Authorization header
            r_missing = await client.get("/api/v1/auth/me")
            assert r_missing.status_code in (401, 403)

            # Invalid token format
            r_bad = await client.get("/api/v1/auth/me", headers={"Authorization": "Bearer invalid-token"})
            assert r_bad.status_code == 401

            # Expired token
            expired = create_access_token({"sub": "ghost-user"}, expires_delta=timedelta(minutes=-5))
            r_exp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"})
            assert r_exp.status_code == 401

            # Token missing `sub`
            no_sub = create_access_token({"role": "admin"})
            r_nosub = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {no_sub}"})
            assert r_nosub.status_code == 401

            # Malformed register payload triggers 422 validation error
            r_422 = await client.post("/api/v1/auth/register", json={"email": "not-an-email"})
            assert r_422.status_code == 422
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_health_degraded_and_503_when_database_offline():
    app.dependency_overrides.clear()
    orig_db = mongodb_module._db
    orig_src = mongodb_module._active_source
    orig_err = mongodb_module._last_error_code

    mongodb_module._db = None
    mongodb_module._active_source = "disconnected"
    mongodb_module._last_error_code = "ip_not_whitelisted_or_tls_error"

    try:
        with patch("app.db.mongodb.ensure_connected", new=AsyncMock(return_value=False)), \
             patch("app.main.ensure_connected", new=AsyncMock(return_value=False)):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                # Health check gracefully returns 200 degraded (never 500)
                health = await client.get("/api/v1/health")
                assert health.status_code == 200
                body = health.json()
                assert body["status"] == "degraded"
                assert body["database"] == "unreachable"
                assert body["database_error"] == "ip_not_whitelisted_or_tls_error"

                # DB-backed route returns clean 503 JSON
                r_503 = await client.post(
                    "/api/v1/auth/login",
                    json={"email": "student@example.com", "password": "Password123!"},
                )
                assert r_503.status_code == 503
                assert "ip_not_whitelisted_or_tls_error" in r_503.json()["detail"]
    finally:
        mongodb_module._db = orig_db
        mongodb_module._active_source = orig_src
        mongodb_module._last_error_code = orig_err


@pytest.mark.asyncio
async def test_unhandled_exception_hides_internal_details():
    """Verify unexpected runtime failures do not leak stack traces or secrets."""
    db = FullPlatformDB()
    app.dependency_overrides[get_database] = lambda: db
    try:
        with patch(
            "app.api.v1.endpoints.auth.verify_password",
            side_effect=RuntimeError("INTERNAL_DB_SECRET_LEAK_CHECK"),
        ):
            # Insert one isolated user so login executes verify_password
            await db.users.insert_one({
                "email": "boom@example.com",
                "full_name": "Boom User",
                "password_hash": hash_password("Pass1234!"),
                "role": "student",
                "is_active": True,
            })
            async with AsyncClient(
                transport=ASGITransport(app=app, raise_app_exceptions=False),
                base_url="http://test",
            ) as client:
                resp = await client.post(
                    "/api/v1/auth/login",
                    json={"email": "boom@example.com", "password": "Pass1234!"},
                )
            assert resp.status_code == 500
            assert "INTERNAL_DB_SECRET_LEAK_CHECK" not in resp.text
            assert resp.json()["detail"] == "An internal server error occurred. Please retry."
    finally:
        app.dependency_overrides.clear()
