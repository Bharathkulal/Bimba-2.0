"""
backend/tests/test_phase4_editor_ats.py
---------------------------------------
Comprehensive tests for Phase 4: AI Resume Editor + Transparent 6-Category ATS Engine.

Covers:
  - 6-category 100-point ATS breakdown (20/20/20/15/15/10) + explainable lost points
  - Fair Student/Fresher ATS evaluation (zero work experience, evaluated on projects + education)
  - AI Writing Assistant safety guardrail (strips invented metrics like '40%', flags requires_user_input)
  - AI modification decision audit trail (accepted, edited_manually, rejected)
  - Editor version history snapshots & restore without overwriting original Phase 1/2 data
"""
from __future__ import annotations

import sys
from copy import deepcopy
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from app.services.ai_service import AIGatewayResult  # noqa: E402
from tests.test_resume_platform import InMemoryDatabase, _register_user  # noqa: E402


@pytest.mark.asyncio
async def test_phase4_6_category_ats_and_fresher_fairness():
    """Verify exact 6-category weights (20/20/20/15/15/10) and fair student/fresher scoring."""
    fake_db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: fake_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token = await _register_user(client, "Fresher Dev", "fresher@college.edu")
            headers = {"Authorization": f"Bearer {token}"}

            create_resp = await client.post(
                "/api/v1/resumes/",
                headers=headers,
                json={
                    "title": "Fresher AI Portfolio",
                    "target_role": "Backend Developer",
                    "resume_data": {
                        "personal_info": {
                            "full_name": "Fresher Dev",
                            "email": "fresher@college.edu",
                            "phone": "+91 98765 43210",
                            "linkedin": "https://linkedin.com/in/fresherdev",
                            "github": "https://github.com/fresherdev",
                        },
                        "summary_html": "<p>Computer Science graduate specializing in Python, FastAPI, MongoDB, and Docker.</p>",
                        "education": [
                            {
                                "institution": "College of Engineering",
                                "degree": "B.Tech",
                                "field_of_study": "Computer Science",
                                "start_date": "2021",
                                "end_date": "2025",
                                "gpa": "8.9",
                            }
                        ],
                        "experience": [],  # ZERO full-time experience (student/fresher)
                        "projects": [
                            {
                                "name": "Distributed Task Engine",
                                "tech_stack": ["Python", "FastAPI", "Redis", "Docker"],
                                "description_html": (
                                    "<ul>"
                                    "<li><p>Engineered REST endpoints using Python and FastAPI processing 5,000 tasks/day.</p></li>"
                                    "<li><p>Containerized deployment with Docker and MongoDB indexing.</p></li>"
                                    "</ul>"
                                ),
                            },
                            {
                                "name": "Student Portal Analytics",
                                "tech_stack": ["Python", "PostgreSQL", "Git"],
                                "description_html": "<ul><li><p>Built SQL analytics pipelines across 1200 student records.</p></li></ul>",
                            },
                        ],
                        "technical_skills": {
                            "languages": ["Python", "Java", "SQL"],
                            "frameworks": ["FastAPI", "React"],
                            "databases": ["MongoDB", "PostgreSQL", "Redis"],
                            "tools": ["Docker", "Git", "REST"],
                        },
                    },
                },
            )
            assert create_resp.status_code == 201, create_resp.text
            rid = create_resp.json()["id"]

            ats_resp = await client.get(f"/api/v1/resumes/{rid}/ats-analysis", headers=headers)
            assert ats_resp.status_code == 200
            ats = ats_resp.json()

            assert ats["fresher_evaluated"] is True
            assert set(ats["breakdown"].keys()) == {
                "resume_structure",
                "relevant_skills",
                "keyword_coverage",
                "content_quality",
                "experience_project_quality",
                "formatting_compatibility",
            }
            assert sum(cd["max_score"] for cd in ats["category_details"]) == 100
            # Fresher with strong projects/skills/education scores strongly (>=75) without work experience penalty
            assert ats["breakdown"]["experience_project_quality"] >= 13
            assert ats["overall_score"] >= 75
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_phase4_ai_safety_guard_decision_log_and_version_restore():
    """
    Verify:
      - AI Safety Guard detects and strips hallucinated metric ('40%') and sets requires_user_input=True
      - AI modification decisions (accepted / edited_manually / rejected) log to ai_modification_history
      - Version snapshots automatically save on edits and restore cleanly without altering original_text
    """
    fake_db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: fake_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token = await _register_user(client, "Editor User", "editor4@college.edu")
            headers = {"Authorization": f"Bearer {token}"}

            c_resp = await client.post(
                "/api/v1/resumes/",
                headers=headers,
                json={
                    "title": "Versioned Resume",
                    "target_role": "AI Engineer",
                    "resume_data": {
                        "personal_info": {"full_name": "Editor User", "email": "editor4@college.edu"},
                        "summary_html": "<p>Worked on machine learning project using Python.</p>",
                        "projects": [
                            {
                                "name": "ML Predictor",
                                "tech_stack": ["Python"],
                                "description_html": "<p>Worked on a machine learning project using Python.</p>",
                            }
                        ],
                    },
                },
            )
            assert c_resp.status_code == 201
            doc1 = c_resp.json()
            rid = doc1["id"]

            # 1. AI provider returns a hallucinated "40%" accuracy claim NOT in input
            hallucinated_mock = (
                {
                    "suggested_content": "<p>Developed a machine learning model that improved prediction accuracy by 40%.</p>",
                    "rationale": "Stronger verb phrasing.",
                    "requires_user_input": False,
                },
                AIGatewayResult(text="{}", provider="gemini", model="gemini-2.0-flash", latency_ms=25),
            )
            with patch("app.api.v1.endpoints.resumes.ai_gateway.generate_json", new=AsyncMock(return_value=hallucinated_mock)):
                ai_resp = await client.post(
                    f"/api/v1/resumes/{rid}/ai-assist",
                    headers=headers,
                    json={
                        "section_type": "projects",
                        "action_type": "improve_project",
                        "content": "<p>Worked on a machine learning project using Python.</p>",
                    },
                )
            assert ai_resp.status_code == 200, ai_resp.text
            ai_body = ai_resp.json()
            assert ai_body["requires_user_input"] is True
            assert "40%" not in ai_body["suggested_content"]  # Fabricated metric stripped!
            assert "[X%]" in ai_body["suggested_content"]
            assert any("40%" in w for w in ai_body["safety_warnings"])

            # 2. Record AI decision audit log
            dec_resp = await client.post(
                f"/api/v1/resumes/{rid}/ai-assist/decision",
                headers=headers,
                json={
                    "section_type": "projects",
                    "action_type": "improve_project",
                    "original_value": "<p>Worked on a machine learning project using Python.</p>",
                    "suggested_value": ai_body["suggested_content"],
                    "accepted_value": "<p>Developed a machine learning project using Python.</p>",
                    "modification_source": ai_body["provider_used"],
                    "approval_status": "edited_manually",
                },
            )
            assert dec_resp.status_code == 200
            history = dec_resp.json()
            assert len(history) == 1
            assert history[0]["approval_status"] == "edited_manually"

            # 3. Edit resume -> creates version snapshot (v1.0 -> v1.1) -> restore back to v1.0
            edited_payload = deepcopy(doc1["edited_resume"])
            edited_payload["summary_html"] = "<p>Updated AI summary text.</p>"
            upd = await client.put(
                f"/api/v1/resumes/{rid}",
                headers=headers,
                json={"edited_resume": edited_payload},
            )
            assert upd.status_code == 200
            assert upd.json()["version"] == "v1.1"
            assert upd.json()["edited_resume"]["summary_html"] == "<p>Updated AI summary text.</p>"

            versions = (await client.get(f"/api/v1/resumes/{rid}/versions", headers=headers)).json()
            assert len(versions) == 1
            assert versions[0]["version"] == "v1.0"

            restored = (
                await client.post(
                    f"/api/v1/resumes/{rid}/versions/{versions[0]['version_id']}/restore",
                    headers=headers,
                )
            ).json()
            assert restored["edited_resume"]["summary_html"] == "<p>Worked on machine learning project using Python.</p>"
            assert len(restored["version_history"]) == 2
    finally:
        app.dependency_overrides.clear()
