"""Targeted isolated tests covering DevOps Phases 7–13 (mocked AI & DB; zero prod access)."""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
import yaml
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.observability import MetricsCollector
from app.db.mongodb import get_database
from app.main import app
from app.services.ai_service import AIGateway, AIGatewayResult, AIGatewayUnavailableError
from app.services.devops_diagnostics_service import (
    MAX_SAFE_RECOVERY_ATTEMPTS,
    classify_error_category,
    compute_error_signature,
    list_diagnostics_and_incidents,
    record_diagnostic_from_log,
    resolve_incident,
    run_safe_recovery_check,
)
from app.services.devops_monitoring_service import (
    get_deployment_status,
    get_devops_analytics,
    get_devops_overview,
    get_performance_and_security,
)


class _FakeCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def __aiter__(self):
        async def _gen():
            for d in self._docs:
                yield d
        return _gen()


class _FakeCollection:
    def __init__(self, docs=None):
        self.docs = list(docs or [])

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    async def find_one(self, query):
        for d in self.docs:
            if all(d.get(k) == v for k, v in query.items()):
                return d
        return None

    async def update_one(self, query, update):
        doc = await self.find_one(query)
        if not doc:
            return
        if "$set" in update:
            doc.update(update["$set"])
        if "$inc" in update:
            for k, v in update["$inc"].items():
                doc[k] = doc.get(k, 0) + v

    def find(self, query=None):
        query = query or {}
        if not query:
            return _FakeCursor(self.docs)
        return _FakeCursor([d for d in self.docs if all(d.get(k) == v for k, v in query.items())])

    async def count_documents(self, query=None):
        query = query or {}
        if not query:
            return len(self.docs)
        return sum(1 for d in self.docs if all(d.get(k) == v for k, v in query.items()))


class _FakeDB:
    def __init__(self, *, ping_ok=True):
        self.ping_ok = ping_ok
        self.devops_logs = _FakeCollection()
        self.devops_alerts = _FakeCollection()
        self.devops_incidents = _FakeCollection()
        self.ai_request_logs = _FakeCollection()

    async def command(self, name):
        if name == "ping" and not self.ping_ok:
            raise ConnectionError("Atlas unreachable")
        return {"ok": 1}


def _make_gateway():
    gw = AIGateway(timeout_seconds=5.0)
    gw._call_gemini = AsyncMock()
    gw._call_groq = AsyncMock()
    gw._call_openrouter = AsyncMock()
    return gw


# ── Phase 7: AI Service Monitoring & Fallback Testing ────────────────────────

@pytest.mark.ai
@pytest.mark.asyncio
async def test_phase7_fallback_chain_and_recovery():
    fake_key_g = "AIza" + "X" * 24
    fake_key_q = "gsk_" + "Y" * 24
    fake_key_o = "sk-or-v1-" + "Z" * 24
    with (
        patch.object(settings, "GEMINI_API_KEY", fake_key_g),
        patch.object(settings, "GROQ_API_KEY", fake_key_q),
        patch.object(settings, "OPENROUTER_API_KEY", fake_key_o),
    ):
        # 1. Gemini success
        gw = _make_gateway()
        gw._call_gemini.return_value = AIGatewayResult(text='{"ok":true}', provider="gemini", model="gemini-2.5-flash", latency_ms=120)
        res = await gw.generate("sys", "usr", expect_json=True)
        assert res.provider == "gemini"
        assert gw.get_provider_monitoring_snapshot()["fallback_count"] == 0

        # 2. Gemini timeout -> Groq success
        gw._call_gemini.side_effect = asyncio.TimeoutError("Request timed out " + fake_key_g)
        gw._call_groq.return_value = AIGatewayResult(text='{"ok":true}', provider="groq", model="openai/gpt-oss-120b", latency_ms=210)
        res = await gw.generate("sys", "usr", expect_json=True)
        assert res.provider == "groq"
        snap = gw.get_provider_monitoring_snapshot()
        assert snap["fallback_count"] == 1
        assert snap["timeout_count"] == 1
        gem = next(p for p in snap["providers"] if p["id"] == "gemini")
        assert gem["timeouts"] == 1
        assert fake_key_g not in (gem["last_error"] or "")

        # 3. Gemini invalid JSON & Groq failure -> OpenRouter success
        gw._call_gemini.side_effect = None
        gw._call_gemini.return_value = AIGatewayResult(text="not-json-at-all", provider="gemini", model="gemini-2.5-flash", latency_ms=90)
        gw._call_groq.side_effect = RuntimeError("Groq 503 Bearer " + fake_key_q)
        gw._call_openrouter.return_value = AIGatewayResult(text='{"ok":true}', provider="openrouter", model="openrouter/free", latency_ms=340)
        res = await gw.generate("sys", "usr", expect_json=True)
        assert res.provider == "openrouter"

        # 4. All providers unavailable
        gw._call_gemini.side_effect = RuntimeError("down")
        gw._call_groq.side_effect = RuntimeError("down")
        gw._call_openrouter.side_effect = RuntimeError("down")
        with pytest.raises(AIGatewayUnavailableError):
            await gw.generate("sys", "usr")
        assert gw.get_provider_monitoring_snapshot()["status"] == "unavailable"

        # 5. Provider recovery resets consecutive failures
        gw._call_gemini.side_effect = None
        gw._call_gemini.return_value = AIGatewayResult(text="OK", provider="gemini", model="gemini-2.5-flash", latency_ms=80)
        res = await gw.generate("sys", "usr")
        assert res.provider == "gemini"
        gem_rec = next(p for p in gw.get_provider_monitoring_snapshot()["providers"] if p["id"] == "gemini")
        assert gem_rec["status"] == "healthy"
        assert gem_rec["consecutive_failures"] == 0


@pytest.mark.ai
def test_phase7_missing_api_configuration_marks_unconfigured():
    with (
        patch.object(settings, "GEMINI_API_KEY", ""),
        patch.object(settings, "GROQ_API_KEY", "your-groq-api-key"),
        patch.object(settings, "OPENROUTER_API_KEY", ""),
    ):
        gw = AIGateway()
        snap = gw.get_provider_monitoring_snapshot()
        assert snap["status"] == "unconfigured"
        assert all(p["status"] == "unconfigured" for p in snap["providers"])


# ── Phase 8 & 12: Error Detection, Diagnostics & Bounded Self-Healing ────────

@pytest.mark.devops
@pytest.mark.asyncio
async def test_phase8_grouping_sanitization_and_categories():
    db = _FakeDB()
    assert classify_error_category({"severity": "ERROR", "module": "mongodb", "event_code": "DB_FAIL", "message": "Atlas failed"}) == "database_failure"
    assert classify_error_category({"severity": "WARNING", "module": "ai_gateway", "event_code": "AI_PROVIDER_FAILED", "message": "Gemini error"}) == "ai_provider_failure"
    assert classify_error_category({"severity": "ERROR", "module": "resume_pipeline", "event_code": "RESUME_EXTRACTION_FAILED", "message": "bad pdf"}) == "resume_extraction"
    assert classify_error_category({"severity": "ERROR", "module": "ats", "event_code": "ATS_ANALYSIS_FAILED", "message": "err"}) == "ats_processing"
    assert classify_error_category({"severity": "WARNING", "module": "job_matching", "event_code": "JOB_AUTO_SYNC_FAILED", "message": "api 502"}) == "job_api_failure"
    assert classify_error_category({"severity": "WARNING", "module": "auth", "event_code": "AUTH_RATE_LIMITED", "message": "429"}) == "authentication"
    assert classify_error_category({"severity": "WARNING", "module": "api", "event_code": "HTTP_SLOW_REQUEST", "message": "Request timeout 2500ms"}) == "request_timeout"
    assert classify_error_category({"severity": "CRITICAL", "module": "api", "event_code": "UNHANDLED_EXCEPTION", "message": "boom"}) == "backend_exception"

    sig1 = compute_error_signature("request_timeout", "api", "HTTP_SLOW_REQUEST", "Slow request 2500ms for 507f1f77bcf86cd799439011")
    sig2 = compute_error_signature("request_timeout", "api", "HTTP_SLOW_REQUEST", "Slow request 4100ms for 507f1f77bcf86cd799439099")
    assert sig1 == sig2

    secret_uri = "mongodb+srv://user:" + "supersecretpass@cluster.example.net/db"
    await record_diagnostic_from_log(db, {
        "severity": "ERROR",
        "module": "mongodb",
        "event_code": "DB_PRIMARY_CONNECT_FAILED",
        "message": f"Failed connecting to {secret_uri}",
        "request_id": "req-1",
    })
    await record_diagnostic_from_log(db, {
        "severity": "ERROR",
        "module": "mongodb",
        "event_code": "DB_PRIMARY_CONNECT_FAILED",
        "message": f"Failed connecting to {secret_uri}",
        "request_id": "req-2",
    })
    listing = await list_diagnostics_and_incidents(db, category="database_failure")
    assert listing["total"] == 1
    item = listing["items"][0]
    assert item["occurrence_count"] == 2
    assert "supersecretpass" not in item["sanitized_message"]
    assert item["priority"] == "SEV-1"
    assert item["manual_review_required"] is True

    resolved = await resolve_incident(db, item["incident_id"], note="Verified Atlas restored")
    assert resolved["status"] == "resolved"


@pytest.mark.devops
@pytest.mark.asyncio
async def test_phase12_recovery_cooldown_retry_limit_and_restrictions():
    db = _FakeDB(ping_ok=False)
    doc = await record_diagnostic_from_log(db, {
        "severity": "ERROR",
        "module": "mongodb",
        "event_code": "DB_PRIMARY_CONNECT_FAILED",
        "message": "Atlas ping failed",
        "request_id": "r1",
    })
    inc_id = doc["incident_id"]

    # First attempt degrades and starts cooldown
    r1 = await run_safe_recovery_check(db, inc_id)
    assert r1["executed"] is True
    assert r1["outcome"] == "still_degraded"

    # Immediate second attempt is blocked by cooldown
    r_cd = await run_safe_recovery_check(db, inc_id)
    assert r_cd["executed"] is False
    assert r_cd["outcome"] == "cooldown_active"

    # Exhaust max retry limit
    for _ in range(MAX_SAFE_RECOVERY_ATTEMPTS - 1):
        await run_safe_recovery_check(db, inc_id, force_bypass_cooldown=True)
    r_limit = await run_safe_recovery_check(db, inc_id, force_bypass_cooldown=True)
    assert r_limit["executed"] is False
    assert r_limit["outcome"] == "retry_limit_reached"

    # New DB incident recovers cleanly when ping succeeds
    db_ok = _FakeDB(ping_ok=True)
    doc_ok = await record_diagnostic_from_log(db_ok, {
        "severity": "ERROR",
        "module": "mongodb",
        "event_code": "DB_PRIMARY_CONNECT_FAILED",
        "message": "Temporary blip",
        "request_id": "r2",
    })
    rec = await run_safe_recovery_check(db_ok, doc_ok["incident_id"])
    assert rec["executed"] is True
    assert rec["outcome"] == "recovered"
    assert rec["incident"]["status"] == "resolved"

    # Restricted category refuses automated recovery
    doc_res = await record_diagnostic_from_log(db_ok, {
        "severity": "ERROR",
        "module": "resume_pipeline",
        "event_code": "RESUME_EXTRACTION_FAILED",
        "message": "Corrupted PDF",
        "request_id": "r3",
    })
    res_block = await run_safe_recovery_check(db_ok, doc_res["incident_id"])
    assert res_block["executed"] is False
    assert res_block["outcome"] == "manual_review_required"


# ── Phase 9: GitHub CI/CD Workflow Verification ──────────────────────────────

@pytest.mark.devops
def test_phase9_ci_workflows_valid_and_read_only():
    root = Path(__file__).resolve().parents[2]
    for name in ("backend-ci.yml", "frontend-ci.yml"):
        wf = yaml.safe_load((root / ".github" / "workflows" / name).read_text(encoding="utf-8"))
        assert wf["permissions"] == {"contents": "read"}
        triggers = wf.get("on") or wf.get(True)
        assert "push" in triggers and "pull_request" in triggers and "workflow_dispatch" in triggers
        assert "main" in triggers["push"]["branches"]


# ── Phase 10, 11 & 13: Deployment, Performance/Security, Analytics & Auth ────

@pytest.mark.devops
@pytest.mark.asyncio
async def test_phase10_deployment_honest_metadata_and_rollback(monkeypatch):
    for var in ("RENDER_GIT_COMMIT", "VERCEL_GIT_COMMIT_SHA", "GIT_COMMIT", "COMMIT_SHA"):
        monkeypatch.delenv(var, raising=False)
    dep = await get_deployment_status(_FakeDB(ping_ok=True))
    assert dep["metadata_available"] is False
    assert dep["commit_sha"] is None
    assert len(dep["rollback_procedure"]) == 5
    assert dep["limitations"]

    monkeypatch.setenv("RENDER_GIT_COMMIT", "abcdef1234567890")
    dep2 = await get_deployment_status(_FakeDB(ping_ok=False))
    assert dep2["metadata_available"] is True
    assert dep2["commit_sha"] == "abcdef1234567890"
    mongo_svc = next(s for s in dep2["services"] if s["key"] == "mongodb")
    assert mongo_svc["status"] == "unreachable"


@pytest.mark.devops
@pytest.mark.asyncio
async def test_phase11_metrics_security_and_phase13_analytics():
    mc = MetricsCollector()
    mc.record_request("GET", "/api/v1/profile?token=secret123", 401, 15.0, "req-sec-1")
    mc.record_request("GET", "/api/admin/users", 403, 12.0, "req-sec-2")
    mc.record_request("GET", "/api/v1/../.env", 404, 8.0, "req-sec-3")
    mc.record_request("POST", "/api/v1/resumes", 504, 2500.0, "req-to-1")
    snap = mc.snapshot()
    assert snap["timeout_count"] == 1
    assert snap["latency_ms"]["slow_requests"] == 1
    assert snap["security_summary"]["total_events"] == 3
    joined = str(snap["security_summary"]["recent_events"])
    assert "secret123" not in joined

    db = _FakeDB()
    empty_an = await get_devops_analytics(db, time_range="7d")
    assert empty_an["has_historical_data"] is False

    now = datetime.now(timezone.utc)
    await db.devops_logs.insert_one({"timestamp": now - timedelta(hours=2), "severity": "ERROR", "event_code": "HTTP_500", "module": "api", "message": "err"})
    await db.devops_logs.insert_one({"timestamp": now - timedelta(days=10), "severity": "ERROR", "event_code": "HTTP_500", "module": "api", "message": "old"})
    an_24h = await get_devops_analytics(db, time_range="24h")
    an_30d = await get_devops_analytics(db, time_range="30d")
    assert an_24h["logs"]["total"] == 1
    assert an_30d["logs"]["total"] == 2
    assert an_30d["has_historical_data"] is True

    perf = await get_performance_and_security(db)
    assert "metrics" in perf and "security" in perf and "retention" in perf
    ov = await get_devops_overview(db, time_range="24h")
    assert "ai_health" in ov and "deployment" in ov and "analytics" in ov


@pytest.mark.devops
def test_phases_7_13_admin_endpoints_reject_unauthenticated():
    db = _FakeDB()
    app.dependency_overrides[get_database] = lambda: db
    try:
        client = TestClient(app)
        for path in (
            "/api/admin/devops/overview",
            "/api/admin/devops/ai-health",
            "/api/admin/devops/diagnostics",
            "/api/admin/devops/incidents",
            "/api/admin/devops/deployment-status",
            "/api/admin/devops/performance-security",
            "/api/admin/devops/analytics?range=24h",
        ):
            r = client.get(path)
            assert r.status_code == 401, f"{path} returned {r.status_code}"
        assert client.post("/api/admin/devops/incidents/inc_fake/recover").status_code == 401
        assert client.patch("/api/admin/devops/incidents/inc_fake/resolve").status_code == 401
    finally:
        app.dependency_overrides.clear()
