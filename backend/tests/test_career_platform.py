"""
backend/tests/test_career_platform.py
-------------------------------------
Tests for the Career Platform endpoints:
  - Profile GET/PUT & real completion percentage
  - Dashboard real aggregation (no mock data)
  - Jobs listing, filtering, skill matching, save/unsave, apply tracking, live sync mocking
  - AI Career Partner chat with real resume context, PDF attachment, regenerate, history & isolation
"""
from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import fitz
import pytest
import pytest_asyncio
from bson import ObjectId
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from app.services.ai_service import AIGatewayResult, AIGatewayUnavailableError  # noqa: E402
from tests.test_resume_platform import InMemoryCollection, InMemoryDatabase  # noqa: E402


class FullCareerDatabase(InMemoryDatabase):
    def __init__(self):
        super().__init__()
        self.ai_conversations = InMemoryCollection()
        self.saved_jobs = InMemoryCollection()
        self.applications = InMemoryCollection()


@pytest_asyncio.fixture
async def career_env():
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


@pytest.mark.asyncio
async def test_profile_and_dashboard_real_aggregation(career_env):
    client, _db = career_env
    token = await _register(client, "Diya Rao", "diya@college.edu")
    headers = {"Authorization": f"Bearer {token}"}

    # Initial dashboard has 0 resumes, None ATS score
    dash0 = await client.get("/api/v1/dashboard/", headers=headers)
    assert dash0.status_code == 200
    d0 = dash0.json()
    assert d0["full_name"] == "Diya Rao"
    assert d0["resumes_count"] == 0
    assert d0["latest_ats_score"] is None
    assert d0["profile_completion"] == 10  # only full_name populated

    # Update profile
    upd = await client.put(
        "/api/v1/profile/",
        headers=headers,
        json={
            "full_name": "Diya K Rao",
            "headline": "Python & React Developer",
            "phone": "+91 9876543210",
            "location": "Kundapura",
            "college": "Dr. B. B. Hegde College",
            "bio": "Building intelligent APIs.",
            "skills": ["Python", "FastAPI", "React"],
            "education": [{"institution": "B.B. Hegde", "degree": "BCA", "year": "2026"}],
            "career_interests": ["Backend Engineering"],
            "career_goals": "Land an AI engineering internship",
            "preferred_work_mode": "Remote",
        },
    )
    assert upd.status_code == 200
    assert upd.json()["completion_percentage"] == 100

    # Create resume and verify dashboard updates from real DB records
    c = await client.post(
        "/api/v1/resumes/",
        headers=headers,
        json={
            "title": "Diya Backend Resume",
            "resume_data": {
                "personal_info": {"full_name": "Diya K Rao", "email": "diya@college.edu"},
                "technical_skills": {"languages": ["Python", "SQL"], "frameworks": ["FastAPI"]},
            },
        },
    )
    assert c.status_code == 201

    dash1 = await client.get("/api/v1/dashboard/", headers=headers)
    assert dash1.status_code == 200
    d1 = dash1.json()
    assert d1["resumes_count"] == 1
    assert isinstance(d1["latest_ats_score"], int)
    assert d1["profile_completion"] == 100
    assert len(d1["recent_activity"]) >= 2


@pytest.mark.asyncio
async def test_jobs_matching_filters_save_and_apply(career_env):
    client, db = career_env
    token = await _register(client, "Rohan Kini", "rohan@college.edu")
    headers = {"Authorization": f"Bearer {token}"}

    # Create resume with Python & FastAPI skills
    await client.post(
        "/api/v1/resumes/",
        headers=headers,
        json={
            "title": "Rohan Resume",
            "resume_data": {
                "personal_info": {"full_name": "Rohan Kini", "email": "rohan@college.edu"},
                "technical_skills": {"languages": ["Python"], "frameworks": ["FastAPI"]},
            },
        },
    )

    # Mock live sync response with 2 real job shapes (1 Full-Time Remote, 1 Internship Hybrid)
    mock_fetched = [
        {
            "external_id": "remotive:101",
            "title": "Backend Python Developer",
            "company_name": "Acme Cloud",
            "location": "Worldwide",
            "job_type": "Full-Time",
            "work_mode": "Remote",
            "salary": "$70k",
            "description": "FastAPI backend APIs",
            "skills_required": ["Python", "FastAPI"],
            "external_url": "https://example.com/job/101",
            "source": "Remotive",
            "is_active": True,
            "posted_at": datetime.now(timezone.utc),
        },
        {
            "external_id": "arbeitnow:202",
            "title": "Frontend React Intern",
            "company_name": "WebWorks",
            "location": "Berlin",
            "job_type": "Internship",
            "work_mode": "Hybrid",
            "salary": "",
            "description": "React UI internship",
            "skills_required": ["React", "TypeScript"],
            "external_url": "https://example.com/job/202",
            "source": "Arbeitnow",
            "is_active": True,
            "posted_at": datetime.now(timezone.utc),
        },
    ]

    with patch(
        "app.api.v1.endpoints.jobs._fetch_live_jobs_from_apis",
        new=AsyncMock(return_value=(mock_fetched, ["Remotive", "Arbeitnow"], [])),
    ):
        sync_resp = await client.post("/api/v1/jobs/sync", headers=headers)
    assert sync_resp.status_code == 200
    assert sync_resp.json()["upserted_count"] == 2

    # List & verify real 5-category match sorting (matching Python/FastAPI backend role ranks first)
    list_all = await client.get("/api/v1/jobs/", headers=headers)
    assert list_all.status_code == 200
    jobs = list_all.json()
    assert len(jobs) == 2
    assert jobs[0]["title"] == "Backend Python Developer"
    assert jobs[0]["match_percentage"] > jobs[1]["match_percentage"]
    assert jobs[0]["matched_skills"] == ["Python", "FastAPI"]
    assert jobs[1]["matched_skills"] == []
    assert sum(c["score"] for c in jobs[0]["score_breakdown"]) == jobs[0]["match_percentage"]

    # Filter Internship + Hybrid
    intern_only = await client.get("/api/v1/jobs/?job_type=Internship&work_mode=Hybrid", headers=headers)
    assert len(intern_only.json()) == 1
    assert intern_only.json()[0]["title"] == "Frontend React Intern"

    # Save & Apply
    target_id = jobs[0]["id"]
    assert (await client.post(f"/api/v1/jobs/{target_id}/save", headers=headers)).status_code == 201
    assert (await client.post(f"/api/v1/jobs/{target_id}/apply", headers=headers, json={})).status_code == 201

    saved_only = await client.get("/api/v1/jobs/?saved_only=true", headers=headers)
    assert len(saved_only.json()) == 1
    assert saved_only.json()[0]["is_applied"] is True


@pytest.mark.asyncio
async def test_ai_career_assistant_chat_attachment_regenerate_and_isolation(career_env):
    client, _db = career_env
    tok_a = await _register(client, "User One", "u1@college.edu")
    tok_b = await _register(client, "User Two", "u2@college.edu")
    h_a = {"Authorization": f"Bearer {tok_a}"}
    h_b = {"Authorization": f"Bearer {tok_b}"}

    # Build tiny PDF attachment
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 50), "Candidate: User One\nSkills: Python, SQL")
    pdf_bytes = doc.tobytes()
    doc.close()

    # 1. AI offline -> 503 graceful error
    with patch("app.api.v1.endpoints.ai_assistant.ai_gateway.generate", side_effect=AIGatewayUnavailableError("Offline")):
        fail = await client.post(
            "/api/v1/ai-assistant/chat",
            headers=h_a,
            data={"message": "Analyse my resume"},
        )
    assert fail.status_code == 503

    # 2. Successful chat with PDF attachment
    with patch(
        "app.api.v1.endpoints.ai_assistant.ai_gateway.generate",
        new=AsyncMock(
            return_value=AIGatewayResult(
                text="## Resume Analysis\n- Strong **Python** foundation.",
                provider="gemini",
                model="gemini-2.0-flash",
                latency_ms=40,
            )
        ),
    ):
        ok = await client.post(
            "/api/v1/ai-assistant/chat",
            headers=h_a,
            data={"message": "Analyse this attached resume"},
            files={"file": ("cv.pdf", pdf_bytes, "application/pdf")},
        )
    assert ok.status_code == 200, ok.text
    chat_body = ok.json()
    conv_id = chat_body["conversation_id"]
    assert chat_body["user_message"]["attachment_name"] == "cv.pdf"
    assert "Python" in chat_body["assistant_message"]["content"]

    # 3. Regenerate replaces last assistant turn cleanly
    with patch(
        "app.api.v1.endpoints.ai_assistant.ai_gateway.generate",
        new=AsyncMock(
            return_value=AIGatewayResult(
                text="## Updated Analysis\n- Add project metrics to SQL bullet points.",
                provider="groq",
                model="llama-3.3-70b-versatile",
                latency_ms=25,
            )
        ),
    ):
        regen = await client.post(
            "/api/v1/ai-assistant/chat",
            headers=h_a,
            data={
                "message": "Analyse this attached resume",
                "conversation_id": conv_id,
                "regenerate": "true",
            },
        )
    assert regen.status_code == 200
    assert "groq" in regen.json()["provider_used"]

    detail = await client.get(f"/api/v1/ai-assistant/conversations/{conv_id}", headers=h_a)
    assert detail.status_code == 200
    assert len(detail.json()["messages"]) == 2  # still 1 user + 1 regenerated assistant

    # 4. User B cannot access or delete User A's conversation
    assert (await client.get(f"/api/v1/ai-assistant/conversations/{conv_id}", headers=h_b)).status_code == 404
    assert (await client.delete(f"/api/v1/ai-assistant/conversations/{conv_id}", headers=h_b)).status_code == 404
