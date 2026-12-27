"""
backend/tests/test_student_journey.py
-------------------------------------
Tests for the connected Student Career & Placement Journey upgrades:
  - Extended dashboard summary (jobs/internships matched, interviews, recent apps, selection status)
  - Placement progress timeline & strict verified-selection rule (`placement_offers` only)
  - Official campus placement selection guard (students cannot self-mark Selected)
  - Skill Gap Analysis against real MongoDB jobs, persistent progress tracking, honest roadmap fallback
  - Mark-all-read notifications scoped per student
"""
from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.security import create_access_token, hash_password  # noqa: E402
from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from app.services.ai_service import AIGatewayUnavailableError  # noqa: E402
from tests.test_phase7_e2e_and_security import FullPlatformDB  # noqa: E402
from tests.test_resume_platform import InMemoryCollection  # noqa: E402


class JourneyTestDB(FullPlatformDB):
    def __init__(self):
        super().__init__()
        self.notifications = InMemoryCollection()
        self.skill_learning_progress = InMemoryCollection()
        self.placement_offers = InMemoryCollection()
        self.placement_interview_participants = InMemoryCollection()
        self.placement_interviews = InMemoryCollection()


async def _seed_student(db: JourneyTestDB, email: str = "student.journey@test.edu"):
    res = await db.users.insert_one({
        "full_name": "Priya Nair",
        "email": email,
        "hashed_password": hash_password("StrongPass#2026"),
        "role": "student",
        "is_active": True,
        "created_at": datetime.now(timezone.utc),
    })
    uid = str(res.inserted_id)
    await db.user_profiles.insert_one({
        "user_id": uid,
        "headline": "BCA Final Year",
        "skills": ["Python", "SQL"],
        "career_interests": ["Backend Developer"],
    })
    token = create_access_token({"sub": uid, "role": "student"})
    return uid, token


@pytest.mark.asyncio
async def test_dashboard_and_placement_progress_verified_selection_rule():
    db = JourneyTestDB()
    uid, token = await _seed_student(db)
    headers = {"Authorization": f"Bearer {token}"}

    await db.jobs.insert_one({
        "external_id": "j1",
        "title": "Python Backend Developer",
        "company_name": "Acme Corp",
        "job_type": "Full-Time",
        "work_mode": "Remote",
        "skills_required": ["Python", "FastAPI", "Docker"],
        "is_active": True,
    })
    await db.jobs.insert_one({
        "external_id": "i1",
        "title": "AI Intern",
        "company_name": "Nova Labs",
        "job_type": "Internship",
        "work_mode": "Hybrid",
        "skills_required": ["Python", "PyTorch"],
        "is_active": True,
    })
    await db.applications.insert_one({
        "user_id": uid,
        "job_title": "Python Backend Developer",
        "company_name": "Acme Corp",
        "status": "Applied",
        "source": "bimba_jobs",
        "applied_at": datetime.now(timezone.utc),
    })

    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Before any official placement offer -> NOT verified selected
            r_dash = await client.get("/api/v1/dashboard/", headers=headers)
            assert r_dash.status_code == 200
            d_body = r_dash.json()
            assert d_body["total_jobs_matched"] == 1
            assert d_body["total_internships_matched"] == 1
            assert d_body["selection_status"] == "in_progress"
            assert d_body["verified_offer"] is None
            assert len(d_body["recent_applications"]) == 1

            r_prog = await client.get("/api/v1/dashboard/placement-progress", headers=headers)
            assert r_prog.status_code == 200
            assert r_prog.json()["is_verified_selected"] is False
            assert len(r_prog.json()["timeline"]) == 7

            # After authorized placement officer writes official offer -> verified selected
            await db.placement_offers.insert_one({
                "student_id": uid,
                "company_name": "Acme Corp",
                "role": "Backend Engineer",
                "package_display": "6 LPA",
                "status": "Selected",
                "created_at": datetime.now(timezone.utc),
            })
            r_prog2 = await client.get("/api/v1/dashboard/placement-progress", headers=headers)
            assert r_prog2.status_code == 200
            assert r_prog2.json()["is_verified_selected"] is True
            assert r_prog2.json()["verified_offer"]["company_name"] == "Acme Corp"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_student_cannot_self_select_campus_placement_application():
    db = JourneyTestDB()
    uid, token = await _seed_student(db, "campus.guard@test.edu")
    app_res = await db.applications.insert_one({
        "user_id": uid,
        "job_title": "Campus Trainee",
        "company_name": "Partner Ltd",
        "status": "Applied",
        "source": "campus_placement",
        "applied_at": datetime.now(timezone.utc),
        "created_at": datetime.now(timezone.utc),
    })
    app_id = str(app_res.inserted_id)

    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_block = await client.patch(
                f"/api/v1/applications/{app_id}/status",
                json={"status": "Selected"},
                headers={"Authorization": f"Bearer {token}"},
            )
            assert r_block.status_code == 403
            assert "placement officer" in r_block.json()["detail"].lower()

            # Withdrawing own application remains permitted
            r_wd = await client.patch(
                f"/api/v1/applications/{app_id}/status",
                json={"status": "Withdrawn"},
                headers={"Authorization": f"Bearer {token}"},
            )
            assert r_wd.status_code == 200
            assert r_wd.json()["status"] == "Withdrawn"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_skill_analysis_progress_and_notifications_read_all():
    db = JourneyTestDB()
    uid, token = await _seed_student(db, "skills@test.edu")
    headers = {"Authorization": f"Bearer {token}"}

    await db.jobs.insert_one({
        "external_id": "j-skill-1",
        "title": "Backend Developer",
        "company_name": "Tech Co",
        "skills_required": ["Python", "Docker", "SQLAlchemy"],
        "is_active": True,
    })
    await db.notifications.insert_one({
        "user_id": uid,
        "title": "New Match",
        "message": "Check Backend Developer",
        "is_read": False,
        "created_at": datetime.now(timezone.utc),
    })

    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_sa = await client.get("/api/v1/skill-analysis/", headers=headers)
            assert r_sa.status_code == 200
            sa = r_sa.json()
            assert "Python" in sa["existing_skills"]
            assert any(m["skill"] == "Docker" for m in sa["missing_skills"])
            # SQLAlchemy shares token? No, SQL vs SQLAlchemy are distinct unless token matches
            assert sa["jobs_analyzed"] == 1

            # Persist learning progress
            r_prog = await client.patch(
                "/api/v1/skill-analysis/progress",
                json={"skill": "Docker", "status": "completed"},
                headers=headers,
            )
            assert r_prog.status_code == 200
            r_sa2 = await client.get("/api/v1/skill-analysis/", headers=headers)
            assert r_sa2.json()["completed_learning_count"] == 1

            # Honest fallback roadmap when AI gateway is unavailable
            with patch(
                "app.api.v1.endpoints.skill_analysis.ai_gateway.generate_json",
                new=AsyncMock(side_effect=AIGatewayUnavailableError("offline")),
            ):
                r_rec = await client.post(
                    "/api/v1/skill-analysis/recommend",
                    json={"skill": "Docker", "target_role": "Backend Developer"},
                    headers=headers,
                )
            assert r_rec.status_code == 200
            rec = r_rec.json()
            assert rec["source"] == "guidance"
            assert "does not guarantee" in rec["disclaimer"].lower()

            # Mark all notifications read
            r_ra = await client.post("/api/v1/dashboard/notifications/read-all", headers=headers)
            assert r_ra.status_code == 200
            assert r_ra.json()["marked_read"] == 1
    finally:
        app.dependency_overrides.clear()
