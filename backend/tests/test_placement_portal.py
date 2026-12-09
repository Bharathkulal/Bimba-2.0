"""
backend/tests/test_placement_portal.py
--------------------------------------
Comprehensive backend tests for the Placement Officer Portal (`/api/placement/*`):
  1. Placement officer login (`tpo_bbhegde` / `Tpo@2026`) + `/auth/me` role & college binding
  2. Unauthenticated access rejected (401/403)
  3. Student role attempting to access `/api/placement/*` rejected (403 Forbidden)
  4. Empty database state returns honest zeros, no division by zero, and empty lists
  5. Real MongoDB statistics, `(placed / eligible) * 100`, department metrics,
     previous-year comparison, upcoming drives, recent activities & PII privacy guard
  6. Strict college-level data isolation (College B records never leak into College A)
  7. Officer profile & settings GET/PUT persistence
"""
from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import pytest_asyncio
from bson import ObjectId
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.security import hash_password  # noqa: E402
from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from tests.test_phase7_e2e_and_security import FullPlatformDB  # noqa: E402
from tests.test_resume_platform import InMemoryCollection  # noqa: E402


class PlacementTestDB(FullPlatformDB):
    def __init__(self):
        super().__init__()
        self.companies = InMemoryCollection()
        self.placement_drives = InMemoryCollection()
        self.placement_offers = InMemoryCollection()
        self.placement_activities = InMemoryCollection()
        self.placement_settings = InMemoryCollection()


@pytest_asyncio.fixture
async def placement_env():
    db = PlacementTestDB()
    app.dependency_overrides[get_database] = lambda: db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client, db
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_placement_officer_auth_student_block_and_empty_state(placement_env):
    client, _db = placement_env

    # 1. Unauthenticated access blocked
    unauth = await client.get("/api/placement/dashboard")
    assert unauth.status_code in (401, 403)

    # 2. Student registration -> Student attempting /api/placement/* gets 403 Forbidden
    reg = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Student Blocked", "email": "student1@college.edu", "password": "StrongPassword123!"},
    )
    assert reg.status_code == 201
    student_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    for ep in ("/api/placement/dashboard", "/api/placement/profile", "/api/placement/settings"):
        forbidden = await client.get(ep, headers=student_headers)
        assert forbidden.status_code == 403

    # Existing student dashboard continues working cleanly
    stu_dash = await client.get("/api/v1/dashboard/", headers=student_headers)
    assert stu_dash.status_code == 200

    # 3. Placement Officer login (`tpo_bbhegde` / `Tpo@2026`)
    login = await client.post(
        "/api/v1/auth/login",
        json={"username": "tpo_bbhegde", "password": "Tpo@2026"},
    )
    assert login.status_code == 200, login.text
    off_token = login.json()["access_token"]
    off_headers = {"Authorization": f"Bearer {off_token}"}

    me = await client.get("/api/v1/auth/me", headers=off_headers)
    assert me.status_code == 200
    assert me.json()["role"] == "placement_officer"
    assert me.json()["college_id"] == "bbhegde-kundapura"

    # 4. Empty database -> exact 0 values, no division by zero, no fake previous comparison
    dash_empty = await client.get("/api/placement/dashboard", headers=off_headers)
    assert dash_empty.status_code == 200, dash_empty.text
    d0 = dash_empty.json()
    assert d0["total_students"] == 0
    assert d0["eligible_students"] == 0
    assert d0["placed_students"] == 0
    assert d0["unplaced_students"] == 0
    assert d0["total_companies"] == 0
    assert d0["active_drives"] == 0
    assert d0["total_offers"] == 0
    assert d0["placement_percentage"] == 0.0
    assert d0["previous_year_comparison"] is None
    assert d0["department_statistics"] == []
    assert d0["recent_activities"] == []
    assert d0["upcoming_drives"] == []


@pytest.mark.asyncio
async def test_placement_dashboard_real_aggregation_and_college_isolation(placement_env):
    client, db = placement_env
    now = datetime.now(timezone.utc)

    # Seed Officer A (College A: bbhegde-kundapura) & Officer B (College B: other-college)
    login_a = await client.post("/api/v1/auth/login", json={"username": "tpo_bbhegde", "password": "Tpo@2026"})
    assert login_a.status_code == 200
    headers_a = {"Authorization": f"Bearer {login_a.json()['access_token']}"}

    officer_b_res = await db.users.insert_one({
        "full_name": "Other College TPO",
        "email": "tpo@othercollege.edu",
        "hashed_password": hash_password("OtherPass123!"),
        "role": "placement_officer",
        "college_id": "other-college",
        "college_name": "Other Engineering Institute",
        "is_active": True,
        "created_at": now,
        "updated_at": now,
    })
    login_b = await client.post("/api/v1/auth/login", json={"email": "tpo@othercollege.edu", "password": "OtherPass123!"})
    headers_b = {"Authorization": f"Bearer {login_b.json()['access_token']}"}

    # Seed 4 students in College A (AY 2026-27): 3 BCA (2 eligible, 1 placed), 1 BSc (1 eligible, 1 placed)
    async def _add_student(name, email, college_id, college_name, dept, eligible, academic_year="2026-27", placed=False):
        u_ins = await db.users.insert_one({
            "full_name": name,
            "email": email,
            "hashed_password": hash_password("Student123!"),
            "role": "student",
            "college_id": college_id,
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        })
        sid = str(u_ins.inserted_id)
        await db.user_profiles.insert_one({
            "user_id": sid,
            "college_id": college_id,
            "college": college_name,
            "department": dept,
            "eligible": eligible,
            "academic_year": academic_year,
            "created_at": now,
            "updated_at": now,
        })
        if placed:
            await db.placement_offers.insert_one({
                "college_id": college_id,
                "student_id": sid,
                "company_name": "CloudTech",
                "academic_year": academic_year,
                "status": "accepted",
                "created_at": now,
            })
        return sid

    s1 = await _add_student("Student A1", "sa1@secret.edu", "bbhegde-kundapura", "Dr. B. B. Hegde First Grade College, Kundapura", "BCA", True, placed=True)
    s2 = await _add_student("Student A2", "sa2@secret.edu", "bbhegde-kundapura", "Dr. B. B. Hegde First Grade College, Kundapura", "BCA", True, placed=False)
    s3 = await _add_student("Student A3", "sa3@secret.edu", "bbhegde-kundapura", "Dr. B. B. Hegde First Grade College, Kundapura", "BCA", False, placed=False)
    s4 = await _add_student("Student A4", "sa4@secret.edu", "bbhegde-kundapura", "Dr. B. B. Hegde First Grade College, Kundapura", "B.Sc", True, placed=True)

    # Historical AY 2025-26 record in College A -> unlocks previous_year_comparison cleanly
    await _add_student("Prev Student", "prev@secret.edu", "bbhegde-kundapura", "Dr. B. B. Hegde First Grade College, Kundapura", "BCA", True, academic_year="2025-26", placed=False)

    # Student + Drive + Company + Offer in College B (MUST BE ISOLATED FROM COLLEGE A!)
    sb1 = await _add_student("Student B1", "sb1@other.edu", "other-college", "Other Engineering Institute", "MCA", True, placed=True)
    await db.companies.insert_one({"college_id": "other-college", "name": "SecretOtherCo"})
    await db.placement_drives.insert_one({
        "college_id": "other-college",
        "company_name": "SecretOtherCo",
        "job_role": "Secret Role",
        "drive_date": now + timedelta(days=5),
        "registration_deadline": now + timedelta(days=3),
        "registered_student_ids": [sb1],
        "status": "upcoming",
        "academic_year": "2026-27",
    })

    # College A companies, drive & activity
    await db.companies.insert_one({"college_id": "bbhegde-kundapura", "name": "CloudTech"})
    await db.companies.insert_one({"college_id": "bbhegde-kundapura", "name": "InfoSys"})
    await db.placement_drives.insert_one({
        "college_id": "bbhegde-kundapura",
        "company_name": "InfoSys",
        "job_role": "Systems Engineer",
        "drive_date": now + timedelta(days=7),
        "registration_deadline": now + timedelta(days=4),
        "registered_student_ids": [s2, s3],
        "status": "upcoming",
        "academic_year": "2026-27",
    })
    await db.placement_activities.insert_one({
        "college_id": "bbhegde-kundapura",
        "academic_year": "2026-27",
        "activity_type": "offer_recorded",
        "title": "Placement offer recorded at CloudTech",
        "description": "Offer confirmed for BCA graduate.",
        "created_at": now,
    })

    resp_a = await client.get("/api/placement/dashboard?academic_year=2026-27", headers=headers_a)
    assert resp_a.status_code == 200, resp_a.text
    da = resp_a.json()

    # Exact verification: 4 students (3 eligible, 2 placed, 2 unplaced -> 66.7%)
    assert da["total_students"] == 4
    assert da["eligible_students"] == 3
    assert da["placed_students"] == 2
    assert da["unplaced_students"] == 2
    assert da["total_companies"] == 2
    assert da["active_drives"] == 1
    assert da["total_offers"] == 2
    assert da["placement_percentage"] == 66.7
    assert da["previous_year_comparison"]["previous_academic_year"] == "2025-26"
    assert da["previous_year_comparison"]["previous_placement_percentage"] == 0.0

    # Department breakdown
    dept_map = {d["department"]: d for d in da["department_statistics"]}
    assert dept_map["BCA"]["total_students"] == 3
    assert dept_map["BCA"]["eligible_students"] == 2
    assert dept_map["BCA"]["placed_students"] == 1
    assert dept_map["BCA"]["placement_percentage"] == 50.0
    assert dept_map["B.Sc"]["placement_percentage"] == 100.0

    # Participating students & drives & activities
    assert da["placement_overview"]["participating_in_recruitment"] == 2
    assert len(da["upcoming_drives"]) == 1
    assert da["upcoming_drives"][0]["company_name"] == "InfoSys"
    assert da["upcoming_drives"][0]["registered_students_count"] == 2
    assert len(da["recent_activities"]) == 1

    # Strict isolation & PII check: College B data & student emails must NOT appear!
    serialized = resp_a.text
    assert "SecretOtherCo" not in serialized
    assert "sa1@secret.edu" not in serialized
    assert "sb1@other.edu" not in serialized

    # Verify Officer B ONLY sees College B's 1 student
    resp_b = await client.get("/api/placement/dashboard?academic_year=2026-27", headers=headers_b)
    assert resp_b.status_code == 200
    assert resp_b.json()["total_students"] == 1
    assert resp_b.json()["placed_students"] == 1
    assert resp_b.json()["placement_percentage"] == 100.0

    # Officer Profile & Settings PUT persistence
    set_upd = await client.put(
        "/api/placement/settings",
        headers=headers_a,
        json={"default_academic_year": "2026-27", "min_eligible_cgpa": 6.5, "email_notifications": False},
    )
    assert set_upd.status_code == 200
    assert set_upd.json()["min_eligible_cgpa"] == 6.5
