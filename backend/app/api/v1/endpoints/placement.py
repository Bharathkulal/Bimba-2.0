"""
app/api/v1/endpoints/placement.py
---------------------------------
Placement Officer Portal API endpoints, strictly protected by:
  1. Valid Bearer JWT (`get_current_user`)
  2. `role == "placement_officer"` (`get_current_placement_officer`)
  3. Strict college-level isolation (`college_id` / normalized `college_name`)

Mounted both at `/api/placement` (exact path `/api/placement/dashboard`)
and `/api/v1/placement` for full consistency with existing API v1 conventions.
"""
from __future__ import annotations

import logging
import math
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set, Tuple

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.v1.endpoints.auth import get_current_placement_officer
from app.db.mongodb import get_database
from app.schemas.placement import (
    DepartmentStatistic,
    PlacementActivityItem,
    PlacementDashboardResponse,
    PlacementOfficerProfileResponse,
    PlacementOverviewStats,
    PlacementSettingsPayload,
    PlacementSettingsResponse,
    PreviousYearComparison,
    StudentCompleteProfileResponse,
    StudentCreatePayload,
    StudentDirectoryItem,
    StudentDirectoryResponse,
    StudentEligibilityConfigPayload,
    StudentImportResult,
    StudentImportRowError,
    StudentPlacementStatusUpdatePayload,
    StudentStatusTogglePayload,
    StudentUpdatePayload,
    UpcomingDriveItem,
)
from app.services.placement_students_service import (
    PLACED_RANK,
    build_complete_student_profile,
    create_college_student_record,
    export_import_template_bytes,
    export_students_bytes,
    load_college_students_dataset,
    normalize_placement_status,
    parse_tabular_student_upload,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/placement", tags=["Placement Officer Portal"])


def _normalize_college_slug(name_or_id: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (name_or_id or "").strip().lower()).strip("-")


def _default_academic_year() -> str:
    now = datetime.now(timezone.utc)
    start_yr = now.year if now.month >= 6 else now.year - 1
    return f"{start_yr}-{str(start_yr + 1)[-2:]}"


def _previous_academic_year(ac_year: str) -> Optional[str]:
    m = re.match(r"^(\d{4})-(\d{2,4})$", (ac_year or "").strip())
    if not m:
        return None
    y1 = int(m.group(1))
    prev_start = y1 - 1
    return f"{prev_start}-{str(prev_start + 1)[-2:]}"


def _resolve_officer_college(officer: dict) -> Tuple[str, str]:
    cname = str(officer.get("college_name") or "").strip()
    cid = str(officer.get("college_id") or "").strip()
    if not cid and cname:
        cid = _normalize_college_slug(cname)
    if not cname:
        cname = cid
    return cid, cname


def _belongs_to_college(
    record_college_id: Any,
    record_college_name: Any,
    target_college_id: str,
    target_college_name: str,
) -> bool:
    rcid = str(record_college_id or "").strip().lower()
    rcname = str(record_college_name or "").strip().lower()
    tcid = target_college_id.strip().lower()
    tcname = target_college_name.strip().lower()

    if rcid and tcid and rcid == tcid:
        return True
    if rcname and tcname:
        if rcname == tcname:
            return True
        if _normalize_college_slug(rcname) == _normalize_college_slug(tcname):
            return True
    return False


def _student_matches_year(user_doc: dict, profile_doc: dict, target_year: str, default_year: str) -> bool:
    rec_year = str(profile_doc.get("academic_year") or user_doc.get("academic_year") or "").strip()
    if rec_year:
        return rec_year == target_year
    return target_year == default_year


async def _compute_year_metrics(
    *,
    db: AsyncIOMotorDatabase,
    college_id: str,
    college_name: str,
    target_year: str,
    default_year: str,
    min_cgpa: float,
) -> Dict[str, Any]:
    """Aggregate real college-scoped student, offer, drive & department metrics from MongoDB."""
    profiles_by_uid: Dict[str, dict] = {}
    async for prof in db.user_profiles.find({}):
        uid = str(prof.get("user_id") or "")
        if uid:
            profiles_by_uid[uid] = prof

    college_students: List[Tuple[dict, dict]] = []
    student_ids_set: Set[str] = set()

    async for u in db.users.find({"role": "student"}):
        uid = str(u.get("_id") or "")
        if not uid:
            continue
        prof = profiles_by_uid.get(uid) or {}
        u_cid = u.get("college_id") or prof.get("college_id")
        u_cname = u.get("college_name") or prof.get("college")
        if not _belongs_to_college(u_cid, u_cname, college_id, college_name):
            continue
        if not _student_matches_year(u, prof, target_year, default_year):
            continue
        college_students.append((u, prof))
        student_ids_set.add(uid)

    # Offers for this college & academic year
    offered_student_ids: Set[str] = set()
    total_offers = 0
    async for off in db.placement_offers.find({"college_id": college_id}):
        off_year = str(off.get("academic_year") or default_year).strip()
        if off_year != target_year:
            continue
        st = str(off.get("status") or "offered").strip().lower()
        if st in ("rejected", "declined", "withdrawn"):
            continue
        total_offers += 1
        sid = str(off.get("student_id") or "")
        if sid:
            offered_student_ids.add(sid)

    # Participating students (distinct college students registered in drives or applications)
    participating_ids: Set[str] = set()
    drive_company_names: Set[str] = set()
    active_drives = 0
    upcoming_drives: List[UpcomingDriveItem] = []

    async for drv in db.placement_drives.find({"college_id": college_id}):
        drv_year = str(drv.get("academic_year") or default_year).strip()
        if drv_year != target_year:
            continue
        comp_name = str(drv.get("company_name") or "").strip()
        if comp_name:
            drive_company_names.add(comp_name.lower())

        for rsid in drv.get("registered_student_ids") or []:
            sid_str = str(rsid)
            if sid_str in student_ids_set:
                participating_ids.add(sid_str)

        drv_status = str(drv.get("status") or "upcoming").strip().lower()
        if drv_status in ("upcoming", "ongoing", "active"):
            active_drives += 1
            dt_val = drv.get("drive_date")
            dl_val = drv.get("registration_deadline")
            reg_ids = drv.get("registered_student_ids") or []
            reg_count = int(drv.get("registered_count") if drv.get("registered_count") is not None else len(reg_ids))
            upcoming_drives.append(
                UpcomingDriveItem(
                    id=str(drv.get("_id")),
                    company_name=comp_name or "Company",
                    job_role=str(drv.get("job_role") or "Role"),
                    drive_date=dt_val.isoformat() if hasattr(dt_val, "isoformat") else str(dt_val or ""),
                    registration_deadline=dl_val.isoformat() if hasattr(dl_val, "isoformat") else str(dl_val or ""),
                    registered_students_count=reg_count,
                    status=drv_status,
                )
            )

    # Also include participating students from college applications scoped to known drives/students
    async for app_doc in db.applications.find({}):
        sid_str = str(app_doc.get("user_id") or "")
        if sid_str in student_ids_set:
            app_year = str(app_doc.get("academic_year") or default_year).strip()
            if app_year == target_year:
                participating_ids.add(sid_str)

    # Total Companies registered for this college (+ active drive companies scoped to college)
    company_names_seen: Set[str] = set(drive_company_names)
    async for comp in db.companies.find({"college_id": college_id}):
        cn = str(comp.get("name") or "").strip().lower()
        if cn:
            company_names_seen.add(cn)

    # Compute student eligibility, placement & department statistics
    total_students = len(college_students)
    eligible_students = 0
    placed_students = 0
    dept_buckets: Dict[str, Dict[str, int]] = {}

    for u_doc, prof_doc in college_students:
        uid = str(u_doc.get("_id"))
        dept = str(prof_doc.get("department") or prof_doc.get("program") or u_doc.get("department") or "General").strip() or "General"
        bucket = dept_buckets.setdefault(dept, {"total": 0, "eligible": 0, "placed": 0})
        bucket["total"] += 1

        # Eligibility check
        is_eligible: bool = False
        if prof_doc.get("eligible") is not None:
            is_eligible = bool(prof_doc.get("eligible"))
        elif u_doc.get("eligible") is not None:
            is_eligible = bool(u_doc.get("eligible"))
        elif prof_doc.get("cgpa") is not None:
            try:
                is_eligible = float(prof_doc["cgpa"]) >= min_cgpa
            except (TypeError, ValueError):
                is_eligible = False

        if is_eligible:
            eligible_students += 1
            bucket["eligible"] += 1

        p_status = str(prof_doc.get("placement_status") or u_doc.get("placement_status") or "").strip().lower()
        is_placed = (uid in offered_student_ids) or (p_status == "placed")
        if is_placed:
            placed_students += 1
            bucket["placed"] += 1

    unplaced_students = max(0, total_students - placed_students)
    not_yet_placed_eligible = max(0, eligible_students - placed_students)
    placement_percentage = (
        round((placed_students / eligible_students) * 100.0, 1) if eligible_students > 0 else 0.0
    )

    department_statistics = [
        DepartmentStatistic(
            department=dname,
            total_students=vals["total"],
            eligible_students=vals["eligible"],
            placed_students=vals["placed"],
            placement_percentage=round((vals["placed"] / vals["eligible"]) * 100.0, 1)
            if vals["eligible"] > 0
            else 0.0,
        )
        for dname, vals in sorted(dept_buckets.items(), key=lambda item: (-item[1]["total"], item[0]))
    ]

    upcoming_drives.sort(key=lambda d: d.drive_date)

    return {
        "total_students": total_students,
        "eligible_students": eligible_students,
        "placed_students": placed_students,
        "unplaced_students": unplaced_students,
        "participating_students": len(participating_ids),
        "not_yet_placed": not_yet_placed_eligible,
        "total_companies": len(company_names_seen),
        "active_drives": active_drives,
        "total_offers": total_offers,
        "placement_percentage": placement_percentage,
        "department_statistics": department_statistics,
        "upcoming_drives": upcoming_drives[:10],
    }


@router.get("/dashboard", response_model=PlacementDashboardResponse)
async def get_placement_dashboard(
    academic_year: Optional[str] = Query(None, max_length=20),
    activities_limit: int = Query(15, ge=1, le=50),
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Aggregated, college-isolated Placement Officer Dashboard backed strictly by MongoDB.
    """
    college_id, college_name = _resolve_officer_college(current_officer)
    settings_doc = await db.placement_settings.find_one({"college_id": college_id}) or {}

    fallback_year = _default_academic_year()
    configured_default_year = str(settings_doc.get("default_academic_year") or fallback_year).strip()
    target_year = (academic_year or configured_default_year).strip()
    min_cgpa = float(settings_doc.get("min_eligible_cgpa") if settings_doc.get("min_eligible_cgpa") is not None else 6.0)

    metrics = await _compute_year_metrics(
        db=db,
        college_id=college_id,
        college_name=college_name,
        target_year=target_year,
        default_year=configured_default_year,
        min_cgpa=min_cgpa,
    )

    # Optional previous-year comparison ONLY when historical records exist in DB
    prev_comparison: Optional[PreviousYearComparison] = None
    prev_year = _previous_academic_year(target_year)
    if prev_year:
        prev_metrics = await _compute_year_metrics(
            db=db,
            college_id=college_id,
            college_name=college_name,
            target_year=prev_year,
            default_year=configured_default_year,
            min_cgpa=min_cgpa,
        )
        if prev_metrics["total_students"] > 0 or prev_metrics["total_offers"] > 0:
            prev_comparison = PreviousYearComparison(
                previous_academic_year=prev_year,
                previous_placed_students=prev_metrics["placed_students"],
                previous_eligible_students=prev_metrics["eligible_students"],
                previous_placement_percentage=prev_metrics["placement_percentage"],
                percentage_delta=round(
                    metrics["placement_percentage"] - prev_metrics["placement_percentage"], 1
                ),
            )

    # Recent placement activities strictly scoped to officer's college & academic year
    activities_raw: List[dict] = []
    async for act in (
        db.placement_activities.find({"college_id": college_id})
        .sort("created_at", -1)
        .limit(activities_limit * 2)
    ):
        act_year = str(act.get("academic_year") or configured_default_year).strip()
        if act_year != target_year:
            continue
        activities_raw.append(act)
        if len(activities_raw) >= activities_limit:
            break

    recent_activities = [
        PlacementActivityItem(
            id=str(act.get("_id")),
            activity_type=str(act.get("activity_type") or "activity"),
            title=str(act.get("title") or "Placement Activity"),
            description=str(act.get("description") or ""),
            created_at=act["created_at"].isoformat()
            if hasattr(act.get("created_at"), "isoformat")
            else str(act.get("created_at") or ""),
        )
        for act in activities_raw
    ]

    # Discover real academic years present in DB for selector
    years_found: Set[str] = {configured_default_year, target_year}
    if prev_comparison:
        years_found.add(prev_comparison.previous_academic_year)
    async for drv in db.placement_drives.find({"college_id": college_id}):
        if drv.get("academic_year"):
            years_found.add(str(drv["academic_year"]).strip())
    async for off in db.placement_offers.find({"college_id": college_id}):
        if off.get("academic_year"):
            years_found.add(str(off["academic_year"]).strip())

    return PlacementDashboardResponse(
        officer_name=str(current_officer.get("full_name") or "Placement Officer"),
        officer_email=str(current_officer.get("email") or ""),
        college_id=college_id,
        college_name=college_name,
        academic_year=target_year,
        available_academic_years=sorted(years_found, reverse=True),
        total_students=metrics["total_students"],
        eligible_students=metrics["eligible_students"],
        placed_students=metrics["placed_students"],
        unplaced_students=metrics["unplaced_students"],
        total_companies=metrics["total_companies"],
        active_drives=metrics["active_drives"],
        total_offers=metrics["total_offers"],
        placement_percentage=metrics["placement_percentage"],
        previous_year_comparison=prev_comparison,
        placement_overview=PlacementOverviewStats(
            placed=metrics["placed_students"],
            unplaced=metrics["unplaced_students"],
            participating_in_recruitment=metrics["participating_students"],
            not_yet_placed=metrics["not_yet_placed"],
        ),
        department_statistics=metrics["department_statistics"],
        recent_activities=recent_activities,
        upcoming_drives=metrics["upcoming_drives"],
    )


@router.get("/profile", response_model=PlacementOfficerProfileResponse)
async def get_placement_officer_profile(
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    uid = str(current_officer["_id"])
    college_id, college_name = _resolve_officer_college(current_officer)
    prof = await db.user_profiles.find_one({"user_id": uid}) or {}
    settings_doc = await db.placement_settings.find_one({"college_id": college_id}) or {}
    return PlacementOfficerProfileResponse(
        user_id=uid,
        full_name=str(current_officer.get("full_name") or ""),
        email=str(current_officer.get("email") or ""),
        username=current_officer.get("username"),
        role=str(current_officer.get("role") or "placement_officer"),
        college_id=college_id,
        college_name=college_name,
        designation=str(prof.get("designation") or "Training & Placement Officer"),
        phone=str(prof.get("phone") or ""),
        default_academic_year=str(settings_doc.get("default_academic_year") or _default_academic_year()),
    )


@router.get("/settings", response_model=PlacementSettingsResponse)
async def get_placement_settings(
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    college_id, college_name = _resolve_officer_college(current_officer)
    doc = await db.placement_settings.find_one({"college_id": college_id}) or {}
    ts = doc.get("updated_at")
    return PlacementSettingsResponse(
        college_id=college_id,
        college_name=college_name,
        default_academic_year=str(doc.get("default_academic_year") or _default_academic_year()),
        min_eligible_cgpa=float(doc.get("min_eligible_cgpa") if doc.get("min_eligible_cgpa") is not None else 6.0),
        max_backlogs=int(doc["max_backlogs"]) if doc.get("max_backlogs") is not None else None,
        email_notifications=bool(doc.get("email_notifications", True)),
        updated_at=ts.isoformat() if hasattr(ts, "isoformat") else str(ts or ""),
    )


@router.put("/settings", response_model=PlacementSettingsResponse)
async def update_placement_settings(
    payload: PlacementSettingsPayload,
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    college_id, college_name = _resolve_officer_college(current_officer)
    now = datetime.now(timezone.utc)
    update_doc = {
        "college_id": college_id,
        "college_name": college_name,
        "default_academic_year": payload.default_academic_year.strip(),
        "min_eligible_cgpa": payload.min_eligible_cgpa,
        "max_backlogs": payload.max_backlogs,
        "email_notifications": payload.email_notifications,
        "updated_at": now,
    }
    await db.placement_settings.update_one(
        {"college_id": college_id},
        {"$set": update_doc, "$setOnInsert": {"created_at": now}},
        upsert=True,
    )
    return PlacementSettingsResponse(
        college_id=college_id,
        college_name=college_name,
        default_academic_year=update_doc["default_academic_year"],
        min_eligible_cgpa=update_doc["min_eligible_cgpa"],
        max_backlogs=update_doc["max_backlogs"],
        email_notifications=update_doc["email_notifications"],
        updated_at=now.isoformat(),
    )


# ── Placement Student Management Helpers & Endpoints ──────────────────────────


def _resolve_student_oid(student_id: str) -> ObjectId:
    try:
        return ObjectId(student_id)
    except (InvalidId, Exception):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid student ID.")


async def _get_college_student_pair(
    db: AsyncIOMotorDatabase,
    student_id: str,
    college_id: str,
    college_name: str,
) -> Tuple[dict, dict]:
    oid = _resolve_student_oid(student_id)
    user_doc = await db.users.find_one({"_id": oid, "role": "student"})
    if not user_doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")
    profile_doc = await db.user_profiles.find_one({"user_id": str(oid)}) or {}
    u_cid = user_doc.get("college_id") or profile_doc.get("college_id")
    u_cname = user_doc.get("college_name") or profile_doc.get("college")
    if not _belongs_to_college(u_cid, u_cname, college_id, college_name):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. Student belongs to another institution.",
        )
    return user_doc, profile_doc


async def _record_placement_activity(
    db: AsyncIOMotorDatabase,
    *,
    college_id: str,
    academic_year: str,
    activity_type: str,
    title: str,
    description: str,
) -> None:
    now = datetime.now(timezone.utc)
    await db.placement_activities.insert_one({
        "college_id": college_id,
        "academic_year": academic_year,
        "activity_type": activity_type,
        "title": title,
        "description": description,
        "created_at": now,
    })


def _filter_and_sort_students(
    items: List[StudentDirectoryItem],
    *,
    search: str = "",
    department: str = "",
    semester: str = "",
    min_cgpa: Optional[float] = None,
    max_backlogs: Optional[int] = None,
    placement_status: str = "",
    eligibility: str = "all",
    active_only: str = "all",
    sort_by: str = "name",
    sort_order: str = "asc",
) -> List[StudentDirectoryItem]:
    filtered = items

    q = (search or "").strip().lower()
    if q:
        filtered = [
            s
            for s in filtered
            if q in s.full_name.lower()
            or q in s.usn.lower()
            or q in s.email.lower()
            or q in (s.username or "").lower()
            or q in s.department.lower()
        ]

    dept_f = (department or "").strip().lower()
    if dept_f and dept_f != "all":
        filtered = [s for s in filtered if s.department.strip().lower() == dept_f]

    sem_f = (semester or "").strip().lower()
    if sem_f and sem_f != "all":
        filtered = [s for s in filtered if s.semester.strip().lower() == sem_f]

    if min_cgpa is not None:
        filtered = [s for s in filtered if s.cgpa is not None and float(s.cgpa) >= float(min_cgpa)]

    if max_backlogs is not None:
        filtered = [s for s in filtered if int(s.backlogs) <= int(max_backlogs)]

    status_f = (placement_status or "").strip().lower()
    if status_f and status_f != "all":
        filtered = [s for s in filtered if s.placement_status.strip().lower() == status_f]

    elig_f = (eligibility or "all").strip().lower()
    if elig_f == "eligible":
        filtered = [s for s in filtered if s.eligible]
    elif elig_f == "ineligible":
        filtered = [s for s in filtered if not s.eligible]

    act_f = (active_only or "all").strip().lower()
    if act_f == "active":
        filtered = [s for s in filtered if s.is_active]
    elif act_f == "inactive":
        filtered = [s for s in filtered if not s.is_active]

    reverse = (sort_order or "asc").strip().lower() == "desc"
    sb = (sort_by or "name").strip().lower()

    def _sort_key(s: StudentDirectoryItem):
        if sb == "usn":
            return (s.usn.lower(), s.full_name.lower())
        if sb == "department":
            return (s.department.lower(), s.full_name.lower())
        if sb == "semester":
            sem_num = int(s.semester) if s.semester.isdigit() else 999
            return (sem_num, s.semester.lower(), s.full_name.lower())
        if sb == "cgpa":
            return (s.cgpa if s.cgpa is not None else -1.0, s.full_name.lower())
        if sb == "placement_status":
            return (PLACED_RANK.get(s.placement_status, -1), s.full_name.lower())
        if sb == "created_at":
            return (s.created_at, s.full_name.lower())
        return (s.full_name.lower(), s.usn.lower())

    return sorted(filtered, key=_sort_key, reverse=reverse)


@router.get("/students", response_model=StudentDirectoryResponse)
async def list_college_students(
    search: str = Query("", max_length=120),
    department: str = Query("", max_length=100),
    semester: str = Query("", max_length=20),
    min_cgpa: Optional[float] = Query(None, ge=0.0, le=10.0),
    max_backlogs: Optional[int] = Query(None, ge=0, le=50),
    placement_status: str = Query("", max_length=40),
    eligibility: str = Query("all", max_length=20),
    active_only: str = Query("all", max_length=20),
    criteria_min_cgpa: Optional[float] = Query(None, ge=0.0, le=10.0),
    criteria_max_backlogs: Optional[int] = Query(None, ge=0, le=50),
    allowed_departments: str = Query("", max_length=300),
    require_resume: bool = Query(False),
    sort_by: str = Query("name", max_length=30),
    sort_order: str = Query("asc", max_length=10),
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=1, le=100),
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    college_id, college_name = _resolve_officer_college(current_officer)
    settings_doc = await db.placement_settings.find_one({"college_id": college_id}) or {}
    default_year = str(settings_doc.get("default_academic_year") or _default_academic_year()).strip()
    college_min_cgpa = float(
        settings_doc.get("min_eligible_cgpa") if settings_doc.get("min_eligible_cgpa") is not None else 6.0
    )
    college_max_backlogs = (
        int(settings_doc["max_backlogs"]) if settings_doc.get("max_backlogs") is not None else None
    )

    allowed_dept_list = [d.strip() for d in allowed_departments.split(",") if d.strip()]
    custom_criteria_active = any([
        criteria_min_cgpa is not None,
        criteria_max_backlogs is not None,
        len(allowed_dept_list) > 0,
        require_resume,
    ])
    effective_min_cgpa = criteria_min_cgpa if criteria_min_cgpa is not None else college_min_cgpa
    effective_max_backlogs = criteria_max_backlogs if criteria_max_backlogs is not None else college_max_backlogs

    dataset = await load_college_students_dataset(
        db=db,
        college_id=college_id,
        college_name=college_name,
        default_academic_year=default_year,
        min_cgpa=effective_min_cgpa,
        max_backlogs=effective_max_backlogs,
        allowed_departments=allowed_dept_list,
        require_resume=require_resume,
        custom_criteria_active=custom_criteria_active,
    )

    filtered = _filter_and_sort_students(
        dataset["items"],
        search=search,
        department=department,
        semester=semester,
        min_cgpa=min_cgpa,
        max_backlogs=max_backlogs,
        placement_status=placement_status,
        eligibility=eligibility,
        active_only=active_only,
        sort_by=sort_by,
        sort_order=sort_order,
    )

    total = len(filtered)
    total_pages = max(1, math.ceil(total / page_size))
    safe_page = min(page, total_pages)
    start = (safe_page - 1) * page_size
    page_items = filtered[start : start + page_size]

    return StudentDirectoryResponse(
        items=page_items,
        total=total,
        page=safe_page,
        page_size=page_size,
        total_pages=total_pages,
        analytics=dataset["analytics"],
        departments=dataset["departments"],
        semesters=dataset["semesters"],
        min_eligible_cgpa=college_min_cgpa,
        max_allowed_backlogs=college_max_backlogs,
        company_drives=dataset["company_drives"],
    )


@router.get("/students/export")
async def export_college_students(
    format: str = Query("csv", pattern="^(csv|xlsx)$"),
    template: bool = Query(False),
    search: str = Query("", max_length=120),
    department: str = Query("", max_length=100),
    semester: str = Query("", max_length=20),
    min_cgpa: Optional[float] = Query(None, ge=0.0, le=10.0),
    max_backlogs: Optional[int] = Query(None, ge=0, le=50),
    placement_status: str = Query("", max_length=40),
    eligibility: str = Query("all", max_length=20),
    active_only: str = Query("all", max_length=20),
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    if template:
        raw, media_type, fname = export_import_template_bytes(format)
        return Response(
            content=raw,
            media_type=media_type,
            headers={"Content-Disposition": f'attachment; filename="{fname}"'},
        )

    college_id, college_name = _resolve_officer_college(current_officer)
    settings_doc = await db.placement_settings.find_one({"college_id": college_id}) or {}
    default_year = str(settings_doc.get("default_academic_year") or _default_academic_year()).strip()
    college_min_cgpa = float(
        settings_doc.get("min_eligible_cgpa") if settings_doc.get("min_eligible_cgpa") is not None else 6.0
    )
    college_max_backlogs = (
        int(settings_doc["max_backlogs"]) if settings_doc.get("max_backlogs") is not None else None
    )

    dataset = await load_college_students_dataset(
        db=db,
        college_id=college_id,
        college_name=college_name,
        default_academic_year=default_year,
        min_cgpa=college_min_cgpa,
        max_backlogs=college_max_backlogs,
    )
    filtered = _filter_and_sort_students(
        dataset["items"],
        search=search,
        department=department,
        semester=semester,
        min_cgpa=min_cgpa,
        max_backlogs=max_backlogs,
        placement_status=placement_status,
        eligibility=eligibility,
        active_only=active_only,
    )
    raw, media_type, fname = export_students_bytes(filtered, format)
    return Response(
        content=raw,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@router.post("/students/import", response_model=StudentImportResult)
async def import_college_students(
    file: UploadFile = File(...),
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    college_id, college_name = _resolve_officer_college(current_officer)
    settings_doc = await db.placement_settings.find_one({"college_id": college_id}) or {}
    default_year = str(settings_doc.get("default_academic_year") or _default_academic_year()).strip()
    min_cgpa = float(
        settings_doc.get("min_eligible_cgpa") if settings_doc.get("min_eligible_cgpa") is not None else 6.0
    )
    max_backlogs = (
        int(settings_doc["max_backlogs"]) if settings_doc.get("max_backlogs") is not None else None
    )

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    try:
        rows = parse_tabular_student_upload(file.filename or "", file_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    imported_students: List[StudentDirectoryItem] = []
    errors: List[StudentImportRowError] = []
    skipped_duplicates = 0

    for entry in rows:
        row_num = entry["row_number"]
        r = entry["data"]
        full_name = str(r.get("full_name") or r.get("name") or r.get("student_name") or "").strip()
        email = str(r.get("email") or r.get("email_address") or "").strip().lower()
        usn = str(r.get("usn") or r.get("roll_number") or r.get("reg_no") or "").strip().upper()
        department = str(r.get("department") or r.get("branch") or r.get("program") or "").strip()
        semester = str(r.get("semester") or r.get("sem") or "").strip()
        phone = str(r.get("phone") or r.get("mobile") or "").strip()
        grad_year = str(r.get("graduation_year") or r.get("passing_year") or "").strip()
        ac_year = str(r.get("academic_year") or default_year).strip()

        if not full_name or not email:
            errors.append(
                StudentImportRowError(
                    row_number=row_num,
                    email=email,
                    usn=usn,
                    reason="Missing required full_name or email.",
                )
            )
            continue

        raw_cgpa = r.get("cgpa")
        cgpa_val: Optional[float] = None
        if raw_cgpa is not None and str(raw_cgpa).strip() != "":
            try:
                cgpa_val = float(raw_cgpa)
                if cgpa_val < 0 or cgpa_val > 10:
                    raise ValueError("out of range")
            except (TypeError, ValueError):
                errors.append(
                    StudentImportRowError(
                        row_number=row_num, email=email, usn=usn, reason=f"Invalid CGPA '{raw_cgpa}' (must be 0-10)."
                    )
                )
                continue

        raw_bl = r.get("backlogs")
        backlogs_val = 0
        if raw_bl is not None and str(raw_bl).strip() != "":
            try:
                backlogs_val = max(0, int(float(raw_bl)))
            except (TypeError, ValueError):
                backlogs_val = 0

        raw_status = normalize_placement_status(r.get("placement_status"))

        try:
            payload = StudentCreatePayload(
                full_name=full_name,
                email=email,
                usn=usn,
                department=department,
                program=department,
                semester=semester,
                cgpa=cgpa_val,
                backlogs=backlogs_val,
                phone=phone,
                graduation_year=grad_year,
                academic_year=ac_year,
                placement_status=raw_status,
            )
        except Exception as exc:
            errors.append(
                StudentImportRowError(row_number=row_num, email=email, usn=usn, reason=f"Validation failed: {exc}")
            )
            continue

        try:
            u_doc, p_doc = await create_college_student_record(
                db=db,
                payload=payload,
                college_id=college_id,
                college_name=college_name,
                default_academic_year=default_year,
                min_cgpa=min_cgpa,
            )
            complete = await build_complete_student_profile(
                db=db,
                user_doc=u_doc,
                profile_doc=p_doc,
                college_id=college_id,
                college_name=college_name,
                default_academic_year=default_year,
                min_cgpa=min_cgpa,
                max_backlogs=max_backlogs,
            )
            imported_students.append(StudentDirectoryItem(**complete.model_dump()))
        except ValueError as dup_exc:
            skipped_duplicates += 1
            errors.append(
                StudentImportRowError(row_number=row_num, email=email, usn=usn, reason=str(dup_exc))
            )

    if imported_students:
        await _record_placement_activity(
            db,
            college_id=college_id,
            academic_year=default_year,
            activity_type="student_registered",
            title=f"Imported {len(imported_students)} student(s)",
            description=f"Batch imported via {file.filename or 'spreadsheet'} ({skipped_duplicates} duplicate(s) skipped).",
        )

    return StudentImportResult(
        imported_count=len(imported_students),
        skipped_duplicate_count=skipped_duplicates,
        error_count=len(errors),
        errors=errors,
        imported_students=imported_students,
    )


@router.put("/students/eligibility-config", response_model=PlacementSettingsResponse)
async def update_student_eligibility_config(
    payload: StudentEligibilityConfigPayload,
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    college_id, college_name = _resolve_officer_college(current_officer)
    now = datetime.now(timezone.utc)
    existing = await db.placement_settings.find_one({"college_id": college_id}) or {}
    ac_year = str(existing.get("default_academic_year") or _default_academic_year()).strip()
    email_notif = bool(existing.get("email_notifications", True))

    await db.placement_settings.update_one(
        {"college_id": college_id},
        {
            "$set": {
                "college_id": college_id,
                "college_name": college_name,
                "default_academic_year": ac_year,
                "min_eligible_cgpa": payload.min_eligible_cgpa,
                "max_backlogs": payload.max_allowed_backlogs,
                "email_notifications": email_notif,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )

    # Keep stored `eligible` flag synchronized for students without manual override
    profiles_by_uid: Dict[str, dict] = {}
    async for p in db.user_profiles.find({}):
        uid = str(p.get("user_id") or "")
        if uid:
            profiles_by_uid[uid] = p

    async for u in db.users.find({"role": "student"}):
        uid = str(u["_id"])
        p = profiles_by_uid.get(uid) or {}
        if not _belongs_to_college(
            u.get("college_id") or p.get("college_id"),
            u.get("college_name") or p.get("college"),
            college_id,
            college_name,
        ):
            continue
        if p.get("eligible_override") is not None or p.get("cgpa") is None:
            continue
        try:
            cgpa_val = float(p["cgpa"])
            bl_val = int(p.get("backlogs") or 0)
        except (TypeError, ValueError):
            continue
        new_elig = bool(u.get("is_active", True)) and cgpa_val >= float(payload.min_eligible_cgpa)
        if payload.max_allowed_backlogs is not None and bl_val > int(payload.max_allowed_backlogs):
            new_elig = False
        await db.user_profiles.update_one(
            {"user_id": uid},
            {"$set": {"eligible": new_elig, "updated_at": now}},
        )

    return PlacementSettingsResponse(
        college_id=college_id,
        college_name=college_name,
        default_academic_year=ac_year,
        min_eligible_cgpa=payload.min_eligible_cgpa,
        max_backlogs=payload.max_allowed_backlogs,
        email_notifications=email_notif,
        updated_at=now.isoformat(),
    )


@router.get("/students/{student_id}", response_model=StudentCompleteProfileResponse)
async def get_college_student_profile(
    student_id: str,
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    college_id, college_name = _resolve_officer_college(current_officer)
    settings_doc = await db.placement_settings.find_one({"college_id": college_id}) or {}
    default_year = str(settings_doc.get("default_academic_year") or _default_academic_year()).strip()
    min_cgpa = float(
        settings_doc.get("min_eligible_cgpa") if settings_doc.get("min_eligible_cgpa") is not None else 6.0
    )
    max_backlogs = (
        int(settings_doc["max_backlogs"]) if settings_doc.get("max_backlogs") is not None else None
    )

    user_doc, profile_doc = await _get_college_student_pair(db, student_id, college_id, college_name)
    return await build_complete_student_profile(
        db=db,
        user_doc=user_doc,
        profile_doc=profile_doc,
        college_id=college_id,
        college_name=college_name,
        default_academic_year=default_year,
        min_cgpa=min_cgpa,
        max_backlogs=max_backlogs,
    )


@router.post("/students", response_model=StudentCompleteProfileResponse, status_code=status.HTTP_201_CREATED)
async def create_college_student(
    payload: StudentCreatePayload,
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    college_id, college_name = _resolve_officer_college(current_officer)
    settings_doc = await db.placement_settings.find_one({"college_id": college_id}) or {}
    default_year = str(settings_doc.get("default_academic_year") or _default_academic_year()).strip()
    min_cgpa = float(
        settings_doc.get("min_eligible_cgpa") if settings_doc.get("min_eligible_cgpa") is not None else 6.0
    )
    max_backlogs = (
        int(settings_doc["max_backlogs"]) if settings_doc.get("max_backlogs") is not None else None
    )

    try:
        user_doc, profile_doc = await create_college_student_record(
            db=db,
            payload=payload,
            college_id=college_id,
            college_name=college_name,
            default_academic_year=default_year,
            min_cgpa=min_cgpa,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))

    await _record_placement_activity(
        db,
        college_id=college_id,
        academic_year=(payload.academic_year or default_year).strip(),
        activity_type="student_registered",
        title=f"Added student {user_doc['full_name']}",
        description=f"USN: {profile_doc.get('usn') or 'N/A'} • Department: {profile_doc.get('department') or 'General'}",
    )

    return await build_complete_student_profile(
        db=db,
        user_doc=user_doc,
        profile_doc=profile_doc,
        college_id=college_id,
        college_name=college_name,
        default_academic_year=default_year,
        min_cgpa=min_cgpa,
        max_backlogs=max_backlogs,
    )


@router.put("/students/{student_id}", response_model=StudentCompleteProfileResponse)
async def update_college_student(
    student_id: str,
    payload: StudentUpdatePayload,
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    college_id, college_name = _resolve_officer_college(current_officer)
    settings_doc = await db.placement_settings.find_one({"college_id": college_id}) or {}
    default_year = str(settings_doc.get("default_academic_year") or _default_academic_year()).strip()
    min_cgpa = float(
        settings_doc.get("min_eligible_cgpa") if settings_doc.get("min_eligible_cgpa") is not None else 6.0
    )
    max_backlogs = (
        int(settings_doc["max_backlogs"]) if settings_doc.get("max_backlogs") is not None else None
    )

    user_doc, profile_doc = await _get_college_student_pair(db, student_id, college_id, college_name)
    oid = user_doc["_id"]
    uid = str(oid)
    now = datetime.now(timezone.utc)

    user_updates: Dict[str, Any] = {"updated_at": now}
    profile_updates: Dict[str, Any] = {
        "college": college_name,
        "college_id": college_id,
        "updated_at": now,
    }

    if payload.full_name is not None:
        user_updates["full_name"] = payload.full_name.strip()

    if payload.email is not None:
        new_email = payload.email.strip().lower()
        existing_email = await db.users.find_one({"email": new_email})
        if existing_email and str(existing_email["_id"]) != uid:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Another account already uses email '{new_email}'.",
            )
        user_updates["email"] = new_email

    if payload.usn is not None:
        clean_usn = payload.usn.strip().upper()
        if clean_usn:
            existing_uname = await db.users.find_one({"username": clean_usn.lower()})
            if existing_uname and str(existing_uname["_id"]) != uid:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Another account already uses USN / username '{clean_usn}'.",
                )
            user_updates["username"] = clean_usn.lower()
        profile_updates["usn"] = clean_usn

    if payload.department is not None:
        profile_updates["department"] = payload.department.strip()
        if payload.program is None and not profile_doc.get("program"):
            profile_updates["program"] = payload.department.strip()
    if payload.program is not None:
        profile_updates["program"] = payload.program.strip()
    if payload.semester is not None:
        profile_updates["semester"] = payload.semester.strip()
    if payload.cgpa is not None:
        profile_updates["cgpa"] = payload.cgpa
    if payload.backlogs is not None:
        profile_updates["backlogs"] = payload.backlogs
    if payload.phone is not None:
        profile_updates["phone"] = payload.phone.strip()
    if payload.location is not None:
        profile_updates["location"] = payload.location.strip()
    if payload.headline is not None:
        profile_updates["headline"] = payload.headline.strip()
    if payload.graduation_year is not None:
        profile_updates["graduation_year"] = payload.graduation_year.strip()
    if payload.academic_year is not None:
        profile_updates["academic_year"] = payload.academic_year.strip()
    if payload.placement_status is not None:
        profile_updates["placement_status"] = payload.placement_status
    if payload.skills is not None:
        profile_updates["skills"] = [s.strip() for s in payload.skills if s.strip()]

    if payload.clear_eligible_override:
        profile_updates["eligible_override"] = None
    elif payload.eligible_override is not None:
        profile_updates["eligible_override"] = payload.eligible_override

    # Recompute `eligible` mirror field cleanly
    eff_override = (
        None
        if payload.clear_eligible_override
        else (payload.eligible_override if payload.eligible_override is not None else profile_doc.get("eligible_override"))
    )
    eff_cgpa = payload.cgpa if payload.cgpa is not None else profile_doc.get("cgpa")
    eff_bl = payload.backlogs if payload.backlogs is not None else int(profile_doc.get("backlogs") or 0)
    if eff_override is not None:
        profile_updates["eligible"] = bool(eff_override)
    elif eff_cgpa is not None:
        elig_calc = bool(user_doc.get("is_active", True)) and float(eff_cgpa) >= min_cgpa
        if max_backlogs is not None and int(eff_bl) > max_backlogs:
            elig_calc = False
        profile_updates["eligible"] = elig_calc

    await db.users.update_one({"_id": oid}, {"$set": user_updates})
    await db.user_profiles.update_one(
        {"user_id": uid},
        {"$set": profile_updates, "$setOnInsert": {"created_at": now, "education": [], "experience": [], "skills": []}},
        upsert=True,
    )

    updated_user, updated_profile = await _get_college_student_pair(db, student_id, college_id, college_name)
    return await build_complete_student_profile(
        db=db,
        user_doc=updated_user,
        profile_doc=updated_profile,
        college_id=college_id,
        college_name=college_name,
        default_academic_year=default_year,
        min_cgpa=min_cgpa,
        max_backlogs=max_backlogs,
    )


@router.patch("/students/{student_id}/status", response_model=StudentCompleteProfileResponse)
async def toggle_college_student_active_status(
    student_id: str,
    payload: StudentStatusTogglePayload,
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    college_id, college_name = _resolve_officer_college(current_officer)
    settings_doc = await db.placement_settings.find_one({"college_id": college_id}) or {}
    default_year = str(settings_doc.get("default_academic_year") or _default_academic_year()).strip()
    min_cgpa = float(
        settings_doc.get("min_eligible_cgpa") if settings_doc.get("min_eligible_cgpa") is not None else 6.0
    )
    max_backlogs = (
        int(settings_doc["max_backlogs"]) if settings_doc.get("max_backlogs") is not None else None
    )

    user_doc, _profile_doc = await _get_college_student_pair(db, student_id, college_id, college_name)
    now = datetime.now(timezone.utc)
    await db.users.update_one(
        {"_id": user_doc["_id"]},
        {"$set": {"is_active": payload.is_active, "updated_at": now}},
    )
    await _record_placement_activity(
        db,
        college_id=college_id,
        academic_year=default_year,
        activity_type="student_status_changed",
        title=f"{'Activated' if payload.is_active else 'Deactivated'} {user_doc.get('full_name', 'student')}",
        description="Student account activation status updated by Placement Officer.",
    )
    updated_user, updated_profile = await _get_college_student_pair(db, student_id, college_id, college_name)
    return await build_complete_student_profile(
        db=db,
        user_doc=updated_user,
        profile_doc=updated_profile,
        college_id=college_id,
        college_name=college_name,
        default_academic_year=default_year,
        min_cgpa=min_cgpa,
        max_backlogs=max_backlogs,
    )


@router.patch("/students/{student_id}/placement-status", response_model=StudentCompleteProfileResponse)
async def update_college_student_placement_status(
    student_id: str,
    payload: StudentPlacementStatusUpdatePayload,
    current_officer: dict = Depends(get_current_placement_officer),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    college_id, college_name = _resolve_officer_college(current_officer)
    settings_doc = await db.placement_settings.find_one({"college_id": college_id}) or {}
    default_year = str(settings_doc.get("default_academic_year") or _default_academic_year()).strip()
    min_cgpa = float(
        settings_doc.get("min_eligible_cgpa") if settings_doc.get("min_eligible_cgpa") is not None else 6.0
    )
    max_backlogs = (
        int(settings_doc["max_backlogs"]) if settings_doc.get("max_backlogs") is not None else None
    )

    user_doc, _profile_doc = await _get_college_student_pair(db, student_id, college_id, college_name)
    now = datetime.now(timezone.utc)
    uid = str(user_doc["_id"])

    await db.user_profiles.update_one(
        {"user_id": uid},
        {
            "$set": {
                "placement_status": payload.placement_status,
                "college": college_name,
                "college_id": college_id,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now, "education": [], "experience": [], "skills": []},
        },
        upsert=True,
    )

    act_type = "offer_recorded" if payload.placement_status in ("Selected", "Placed") else (
        "shortlisted" if payload.placement_status == "Shortlisted" else "interview_updated"
    )
    comp_suffix = f" ({payload.company_name.strip()})" if payload.company_name.strip() else ""
    await _record_placement_activity(
        db,
        college_id=college_id,
        academic_year=default_year,
        activity_type=act_type,
        title=f"{user_doc.get('full_name', 'Student')} → {payload.placement_status}{comp_suffix}",
        description=payload.notes.strip() or f"Placement progress updated to {payload.placement_status}.",
    )

    updated_user, updated_profile = await _get_college_student_pair(db, student_id, college_id, college_name)
    return await build_complete_student_profile(
        db=db,
        user_doc=updated_user,
        profile_doc=updated_profile,
        college_id=college_id,
        college_name=college_name,
        default_academic_year=default_year,
        min_cgpa=min_cgpa,
        max_backlogs=max_backlogs,
    )
