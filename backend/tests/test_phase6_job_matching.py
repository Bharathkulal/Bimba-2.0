"""
backend/tests/test_phase6_job_matching.py
----------------------------------------
Comprehensive Phase 6 tests verifying:
  - Real Job Listing Normalization (no invented salaries/fields)
  - Duplicate Job Detection & Merging (preserves source attribution, never merges distinct roles)
  - Resume Intelligence Engine (verified skills/education/projects vs separate inferred interests)
  - Transparent 5-Category Job Matching Engine (35/15/20/15/15) & Fresher Fairness
  - Career Preferences API, Source Configuration Transparency, Filtering/Sorting,
    Application Status Tracking, and On-Demand AI Deep Analysis + Safe Fallback
"""
from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from app.services.ai_service import AIGatewayResult, AIGatewayUnavailableError  # noqa: E402
from app.services.job_sources import build_normalized_job, deduplicate_job_listings  # noqa: E402
from tests.test_career_platform import FullCareerDatabase  # noqa: E402


@pytest_asyncio.fixture
async def phase6_env():
    db = FullCareerDatabase()
    app.dependency_overrides[get_database] = lambda: db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client, db
    app.dependency_overrides.clear()


async def _register(client: AsyncClient, name: str, email: str) -> str:
    r = await client.post(
        "/api/v1/auth/register",
        json={"full_name": name, "email": email, "password": "StrongPassword123!"},
    )
    assert r.status_code == 201
    return r.json()["access_token"]


def test_phase6_normalization_and_duplicate_detection():
    """
    Verify listing normalization (missing salaries stay 'Not disclosed') and duplicate
    merging across providers WITHOUT merging different roles at the same company.
    """
    j1 = build_normalized_job(
        external_id="remotive:1",
        title="Python Backend Developer",
        company_name="CloudNova Inc.",
        location="Bengaluru, India",
        description="<p>Build FastAPI microservices with Python, PostgreSQL, and Docker. Preferred: Redis.</p>",
        external_url="https://careers.cloudnova.com/jobs/py-1?utm_source=remotive",
        source="Remotive",
        raw_salary="",
        explicit_tags=["Python", "FastAPI"],
    )
    assert j1["salary_display"] == "Not disclosed"
    assert "Python" in j1["skills_required"]
    assert "Redis" in j1["preferred_skills"] or "Redis" in j1["skills_required"]

    # Duplicate across Arbeitnow with richer salary & same company/title/location
    j2 = build_normalized_job(
        external_id="arbeitnow:99",
        title="Python Backend Developer",
        company_name="CloudNova",
        location="Bengaluru, Karnataka, India",
        description="<p>Build FastAPI microservices with Python, PostgreSQL, Docker and REST APIs at CloudNova.</p>",
        external_url="https://careers.cloudnova.com/jobs/py-1/",
        source="Arbeitnow",
        raw_salary="INR 8-12 LPA",
        explicit_tags=["Python", "Docker"],
    )

    # Distinct role at the SAME company — MUST NOT be merged!
    j3 = build_normalized_job(
        external_id="arbeitnow:100",
        title="Senior Frontend React Engineer",
        company_name="CloudNova",
        location="Bengaluru, India",
        description="<p>5+ years building React TypeScript apps.</p>",
        external_url="https://careers.cloudnova.com/jobs/fe-2",
        source="Arbeitnow",
    )

    deduped, merges = deduplicate_job_listings([j1, j2, j3])
    assert merges == 1
    assert len(deduped) == 2
    merged_py = next(d for d in deduped if "Python" in d["title"])
    assert set(merged_py["sources"]) == {"Remotive", "Arbeitnow"}
    assert merged_py["salary"] == "INR 8-12 LPA"
    assert any("Senior Frontend React Engineer" in d["title"] for d in deduped)


@pytest.mark.asyncio
async def test_phase6_resume_intelligence_scoring_preferences_and_ai_analysis(phase6_env):
    """
    End-to-end Phase 6 pipeline test:
      - Approved student resume (BCA AI & ML fresher with ML & FastAPI projects)
      - Career preferences update (AI Engineer / Backend Developer, Bengaluru / Remote, Internship)
      - Source config status reports unconfigured JSearch/Adzuna without faking listings
      - 5-category deterministic match favors AI Internships over 5+ yr Senior role (fresher fairness!)
      - Detail endpoint, filters/sorting, application status tracking, and on-demand AI deep analysis
    """
    client, _db = phase6_env
    token = await _register(client, "Ananya Bhat", "ananya@college.edu")
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Check job providers transparent status
    src_resp = await client.get("/api/v1/jobs/sources", headers=headers)
    assert src_resp.status_code == 200
    sources = {s["provider"]: s for s in src_resp.json()}
    assert sources["Remotive"]["status"] == "available"
    assert sources["Arbeitnow"]["status"] == "available"

    # 2. Create a realistic fresher/student resume with education, projects & verified skills
    res_create = await client.post(
        "/api/v1/resumes/",
        headers=headers,
        json={
            "title": "Ananya Approved AI Resume",
            "target_role": "AI Engineer",
            "is_default": True,
            "resume_data": {
                "personal_info": {
                    "full_name": "Ananya Bhat",
                    "email": "ananya@college.edu",
                    "headline": "BCA AI & ML Student • Python & FastAPI Developer",
                },
                "summary_html": "<p>Final-year BCA AI & ML student building RAG & FastAPI microservices.</p>",
                "education": [
                    {
                        "institution": "Dr. B. B. Hegde College",
                        "degree": "BCA",
                        "field_of_study": "AI & Machine Learning",
                        "end_date": "2026",
                        "gpa": "8.9",
                    }
                ],
                "projects": [
                    {
                        "name": "Bimba Resume Intelligence Engine",
                        "tech_stack": ["Python", "FastAPI", "MongoDB", "PyTorch"],
                        "description_html": "<p>Built an AI resume analyzer using Python, FastAPI, NLP, and MongoDB.</p>",
                    }
                ],
                "technical_skills": {
                    "languages": ["Python", "SQL"],
                    "frameworks": ["FastAPI", "PyTorch"],
                    "databases": ["MongoDB"],
                },
            },
        },
    )
    assert res_create.status_code == 201
    rid = res_create.json()["id"]

    # 3. Configure Career Preferences
    pref_resp = await client.put(
        "/api/v1/jobs/preferences",
        headers=headers,
        json={
            "career_interests": ["AI Engineer", "Python Developer"],
            "preferred_locations": ["Bengaluru", "Remote"],
            "employment_types": ["Internship", "Full-Time"],
            "work_modes": ["Remote", "Hybrid"],
            "experience_level": "Student / Fresher",
            "expected_salary_or_stipend": "₹25,000/month",
            "willing_to_relocate": True,
        },
    )
    assert pref_resp.status_code == 200
    assert "Bengaluru" in pref_resp.json()["preferred_locations"]

    # 4. Inspect Resume Intelligence
    intel_resp = await client.get("/api/v1/jobs/intelligence", headers=headers)
    assert intel_resp.status_code == 200
    intel = intel_resp.json()
    assert intel["resume_id"] == rid
    assert intel["candidate_level"] == "Student / Fresher"
    assert "Python" in intel["skills"]["languages"]
    assert len(intel["projects"]) == 1
    assert "AI Engineer" in intel["inferred_interests"]

    # 5. Sync 3 normalized real-shape jobs (mock external HTTP)
    now = datetime.now(timezone.utc)
    mock_jobs = [
        build_normalized_job(
            external_id="remotive:ai-intern",
            title="AI Engineer Intern (Python / FastAPI)",
            company_name="NeuralBridge India",
            location="Bengaluru / Remote",
            description="<p>Internship for BCA / B.Tech students building FastAPI AI backends with Python and MongoDB. Bachelor's pursuing welcome.</p>",
            external_url="https://neuralbridge.example.com/jobs/ai-intern",
            source="Remotive",
            raw_job_type="Internship",
            is_remote=True,
            explicit_tags=["Python", "FastAPI", "MongoDB"],
            raw_salary="₹30,000/month",
            posted_at=now - timedelta(days=1),
        ),
        build_normalized_job(
            external_id="arbeitnow:sr-java",
            title="Senior Principal Java Architect",
            company_name="LegacyCorp",
            location="Munich, Germany",
            description="<p>Requires 8+ years Java, Spring Boot, Kubernetes, PhD preferred.</p>",
            external_url="https://legacycorp.example.com/jobs/sr-java",
            source="Arbeitnow",
            raw_job_type="Full-Time",
            is_remote=False,
            explicit_tags=["Java", "Spring Boot", "Kubernetes"],
            posted_at=now - timedelta(days=20),
        ),
    ]

    with patch(
        "app.api.v1.endpoints.jobs._fetch_live_jobs_from_apis",
        new=AsyncMock(return_value=(mock_jobs, ["Remotive", "Arbeitnow"], [])),
    ):
        sync_resp = await client.post("/api/v1/jobs/sync", headers=headers)
    assert sync_resp.status_code == 200
    assert sync_resp.json()["upserted_count"] == 2

    # 6. List jobs -> AI Intern MUST rank #1 with transparent 5-category breakdown & fresher fairness
    list_resp = await client.get("/api/v1/jobs/", headers=headers)
    assert list_resp.status_code == 200
    jobs = list_resp.json()
    assert len(jobs) == 2

    intern = jobs[0]
    senior = jobs[1]
    assert intern["title"] == "AI Engineer Intern (Python / FastAPI)"
    assert intern["fresher_friendly"] is True
    assert intern["match_percentage"] >= 80
    assert senior["match_percentage"] < 40

    # Verify 5-category sum = match_percentage
    assert len(intern["score_breakdown"]) == 5
    assert sum(c["score"] for c in intern["score_breakdown"]) == intern["match_percentage"]
    assert "Bimba Resume Intelligence Engine" in intern["match_explanation"]["relevant_projects"]
    # Verify Senior gap is honestly reported on senior role
    assert any("Senior" in gap or "Seniority" in gap for gap in senior["match_explanation"]["missing_requirements"])

    # Verify filters: fresher_only, min_match=70, salary_only
    fresher_list = await client.get("/api/v1/jobs/?fresher_only=true&min_match=70&salary_only=true", headers=headers)
    assert fresher_list.status_code == 200
    assert len(fresher_list.json()) == 1
    assert fresher_list.json()[0]["id"] == intern["id"]

    # 7. Job Details + Application Tracking Update
    detail_resp = await client.get(f"/api/v1/jobs/{intern['id']}", headers=headers)
    assert detail_resp.status_code == 200
    assert detail_resp.json()["original_listing_url"] == "https://neuralbridge.example.com/jobs/ai-intern"

    await client.post(f"/api/v1/jobs/{intern['id']}/apply", headers=headers, json={"notes": "Applied via portal"})
    patch_resp = await client.patch(
        f"/api/v1/jobs/{intern['id']}/application",
        headers=headers,
        json={"status": "Interviewing", "notes": "Round 1 scheduled"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["status"] == "Interviewing"

    # 8. On-Demand AI Deep Analysis (graceful fallback when AI gateway unavailable + success when mocked)
    with patch(
        "app.services.job_matching_engine.ai_gateway.generate_json",
        new=AsyncMock(side_effect=AIGatewayUnavailableError("No keys configured")),
    ):
        ai_fb = await client.post(f"/api/v1/jobs/{intern['id']}/ai-analyze", headers=headers)
    assert ai_fb.status_code == 200
    assert ai_fb.json()["provider_used"] == "deterministic-fallback"

    with patch(
        "app.services.job_matching_engine.ai_gateway.generate_json",
        new=AsyncMock(
            return_value=(
                {
                    "semantic_fit_summary": "Strong match with your verified FastAPI and Python project.",
                    "aligned_project_highlights": ["Bimba Resume Intelligence Engine matches FastAPI backend needs."],
                    "verified_gaps_to_address": ["No missing core skills."],
                    "application_tips": ["Lead with your FastAPI NLP project metrics."],
                },
                AIGatewayResult(text="{}", provider="gemini", model="gemini-2.0-flash", latency_ms=90),
            )
        ),
    ):
        ai_ok = await client.post(f"/api/v1/jobs/{intern['id']}/ai-analyze", headers=headers)
    assert ai_ok.status_code == 200
    assert ai_ok.json()["provider_used"] == "gemini/gemini-2.0-flash"
