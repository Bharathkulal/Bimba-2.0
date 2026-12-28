"""
backend/tests/test_phase7_ai_devops.py
--------------------------------------
Tests for Phase 7 AI-Assisted DevOps Error Resolution:
  - Deterministic error classification across all 6 categories
  - JUnit XML failure extraction
  - Strict secret redaction (MongoDB, JWT, API keys, GitHub tokens, AWS keys, Render hooks)
  - Mocked `ai_gateway` structured root-cause analysis & defensive output re-redaction
  - Honest `ai_status="skipped"` when AI is disabled or unconfigured
  - Markdown report generation with safety disclaimer and zero leaked secrets
"""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.ai_service import AIGatewayResult  # noqa: E402
from scripts.ai_devops_analyzer import (  # noqa: E402
    classify_errors,
    extract_relevant_excerpt,
    parse_junit_failures,
    redact_for_ai,
    render_markdown_report,
    run_analysis,
)


def test_secret_redaction_blocks_all_ci_and_app_secrets():
    dirty = (
        "MONGODB_URL=mongodb+srv://admin:RealPass99@cluster0.mongodb.net/bimba_ai\n"
        "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc.def\n"
        "ghp_1234567890abcdefghijklmnop\n"
        "github_pat_1234567890_abcdefghijklmnop\n"
        "AKIAIOSFODNN7EXAMPLE\n"
        "https://api.render.com/deploy/srv-abc123?key=secret999\n"
        "GEMINI_API_KEY=AIzaSySecretKeyValue1234567890\n"
        "gsk_1234567890abcdef1234\n"
        "VERCEL_TOKEN=vtok_secret_value\n"
    )
    clean = redact_for_ai(dirty)
    for forbidden in (
        "RealPass99",
        "eyJhbGciOiJIUzI1NiJ9",
        "ghp_1234567890abcdefghijklmnop",
        "github_pat_1234567890_abcdefghijklmnop",
        "AKIAIOSFODNN7EXAMPLE",
        "srv-abc123?key=secret999",
        "AIzaSySecretKeyValue1234567890",
        "gsk_1234567890abcdef1234",
        "vtok_secret_value",
    ):
        assert forbidden not in clean


def test_error_classifiers_cover_all_six_categories():
    assert "failing_pytest" in classify_errors("FAILED tests/test_auth.py::test_login - AssertionError")
    assert "failing_vitest" in classify_errors("FAIL src/components/Login.test.jsx > renders form")
    assert "frontend_build_error" in classify_errors("Rollup failed to resolve import './missing.js'")
    assert "backend_exception" in classify_errors("Traceback (most recent call last):\nModuleNotFoundError: No module named 'foo'")
    assert "api_failure" in classify_errors("OPTIONS /api/v1/auth/login -> Disallowed CORS origin")
    assert "dependency_conflict" in classify_errors("ERROR: ResolutionImpossible: motor 3.6 conflicts with pymongo 4.10")
    assert classify_errors("everything looks fine") == ["unclassified_failure"]


def test_parse_junit_xml_failures(tmp_path: Path):
    xml = """<?xml version="1.0" encoding="utf-8"?>
    <testsuite name="pytest" tests="2" failures="1" errors="0">
      <testcase classname="tests.test_auth" name="test_ok" time="0.1"/>
      <testcase classname="tests.test_auth" name="test_fail" time="0.2">
        <failure message="assert 500 == 200">Bearer supersecrettoken123 failed</failure>
      </testcase>
    </testsuite>
    """
    junit = tmp_path / "junit.xml"
    junit.write_text(xml, encoding="utf-8")
    failures = parse_junit_failures(junit)
    assert len(failures) == 1
    assert failures[0]["test"] == "tests.test_auth::test_fail"
    assert "supersecrettoken123" not in failures[0]["detail"]


@pytest.mark.asyncio
async def test_run_analysis_no_ai_reports_skipped_honestly():
    log = "FAILED tests/test_sample.py::test_x\nAssertionError: expected 200 got 500"
    report = await run_analysis(raw_log=log, metadata={"workflow": "Backend CI", "branch": "fix/demo"}, use_ai=False)
    assert report["ai"]["ai_status"] == "skipped"
    assert report["ai"]["analysis"] is None
    assert "failing_pytest" in report["categories"]

    md = render_markdown_report(report)
    assert "Advisory analysis only" in md
    assert "human review" in md.lower()


@pytest.mark.asyncio
async def test_run_analysis_uses_ai_gateway_with_redacted_prompt_only():
    raw_log = (
        "Traceback (most recent call last):\n"
        "  File 'app/db/mongodb.py', line 20, in _try_connect\n"
        "RuntimeError: failed mongodb+srv://user:TOP_SECRET_PW@cluster.mongodb.net/\n"
    )
    fake_parsed = {
        "summary": "MongoDB Atlas TLS connection failed.",
        "probable_root_cause": "IP address not allowlisted in Atlas Network Access.",
        "explanation": "Server TLS handshake aborted before auth.",
        "affected_files": [{"path": "backend/app/db/mongodb.py", "reason": "Connection helper"}],
        "proposed_patch": "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-old\n+new",
        "side_effects": ["None if network access is configured properly"],
        "verification_steps": ["Check /api/v1/health returns database: connected"],
        "confidence": "high",
    }
    fake_result = AIGatewayResult(
        text="{}",
        provider="gemini",
        model="gemini-2.5-flash",
        latency_ms=250,
    )

    mock_gen = AsyncMock(return_value=(fake_parsed, fake_result))
    with patch("app.services.ai_service.ai_gateway.get_configured_providers", return_value=[{"id": "gemini", "configured": True}]), \
         patch("app.services.ai_service.ai_gateway.generate_json", mock_gen):
        report = await run_analysis(raw_log=raw_log, metadata={"workflow": "Backend CI"}, use_ai=True)

    # Confirm secret NEVER entered the AI prompt
    sent_prompt = mock_gen.call_args.kwargs["user_prompt"]
    assert "TOP_SECRET_PW" not in sent_prompt
    assert report["ai"]["ai_status"] == "completed"
    assert report["ai"]["provider"] == "gemini"
    assert report["ai"]["analysis"]["confidence"] == "high"

    md = render_markdown_report(report)
    assert "Proposed Patch (Not Applied — Human Review Required)" in md
    assert "TOP_SECRET_PW" not in md


def test_excerpt_truncation_keeps_error_context():
    filler = "\n".join(f"info line {i} all normal" for i in range(600))
    log = f"{filler}\nERROR: ResolutionImpossible on motor==3.6.0\n{filler}"
    excerpt = extract_relevant_excerpt(log, max_chars=500)
    assert len(excerpt) <= 500
    assert "ResolutionImpossible" in excerpt
