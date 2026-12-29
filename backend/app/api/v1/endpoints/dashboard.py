"""
app/api/v1/endpoints/dashboard.py
---------------------------------
Mobile-first Career Dashboard summary endpoint powered exclusively by real MongoDB records
scoped to the authenticated user:
  GET /api/v1/dashboard/
"""
from __future__ import annotations

import asyncio
from typing import List, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel, Field

from app.api.v1.endpoints.auth import get_current_user
from app.api.v1.endpoints.jobs import _query_matched_jobs
from app.api.v1.endpoints.profile import compute_profile_completion
from app.db.mongodb import get_database
from app.schemas.jobs import JobOut
from app.schemas.resume import ResumeData, legacy_sections_to_resume_data

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


class ActivityItemOut(BaseModel):
    id: str
    title: str
    category: str  # "resume" | "ats" | "application" | "ai"
    timestamp: str
    badge: str = ""


class SkillProgressOut(BaseModel):
    skills_count: int = 0
    resume_skills: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    coverage_percentage: Optional[int] = None


class RecentApplicationOut(BaseModel):
    id: str
    job_title: str
    company_name: str
    status: str = "Applied"
    application_type: str = "Job"
    applied_at: str = ""


class UpcomingInterviewItemOut(BaseModel):
    id: str
    title: str
    company_name: str = ""
    interview_date: str = ""
    start_time: str = ""
    mode: str = ""
    source: str = "application"  # "campus" | "application"


class VerifiedOfferOut(BaseModel):
    company_name: str
    role: str = ""
    package_display: str = ""
    offer_status: str = "Selected"
    confirmed_at: str = ""


class PlacementTimelineStepOut(BaseModel):
    key: str
    label: str
    status: str  # "completed" | "in_progress" | "pending"
    detail: str
    timestamp: str = ""


class PlacementProgressOut(BaseModel):
    resume_completion: bool = False
    resume_count: int = 0
    latest_resume_version: str = ""
    latest_ats_score: Optional[int] = None
    skills_count: int = 0
    skills_completed_learning: int = 0
    jobs_matched: int = 0
    internships_matched: int = 0
    applications_submitted: int = 0
    interviews_attended: int = 0
    is_verified_selected: bool = False
    selection_status: str = "In Progress"
    verified_offer: Optional[VerifiedOfferOut] = None
    timeline: List[PlacementTimelineStepOut] = Field(default_factory=list)


class DashboardSummaryOut(BaseModel):
    full_name: str
    headline: str = ""
    profile_completion: int
    resumes_count: int
    latest_ats_score: Optional[int] = None
    default_resume_id: Optional[str] = None
    default_resume_title: Optional[str] = None
    recommended_jobs: List[JobOut] = Field(default_factory=list)
    recommended_internships: List[JobOut] = Field(default_factory=list)
    skill_progress: SkillProgressOut
    recent_activity: List[ActivityItemOut] = Field(default_factory=list)
    applications_count: int = 0
    saved_jobs_count: int = 0
    total_jobs_matched: int = 0
    total_internships_matched: int = 0
    interviews_count: int = 0
    selection_status: str = "not_started"
    verified_offer: Optional[VerifiedOfferOut] = None
    recent_applications: List[RecentApplicationOut] = Field(default_factory=list)
    upcoming_interviews: List[UpcomingInterviewItemOut] = Field(default_factory=list)


@router.get("/", response_model=DashboardSummaryOut)
async def get_dashboard_summary(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])

    async def _fetch_resumes():
        return [r async for r in db.resumes.find({"user_id": user_id}).sort([("is_default", -1), ("updated_at", -1)])]

    async def _fetch_recent_apps():
        return [d async for d in db.applications.find({"user_id": user_id}).sort("applied_at", -1).limit(20)]

    async def _fetch_ats():
        return [a async for a in db.ats_analysis.find({"user_id": user_id}).sort("created_at", -1).limit(2)]

    async def _fetch_ai_convs():
        return [c async for c in db.ai_conversations.find({"user_id": user_id}).sort("updated_at", -1).limit(2)]

    async def _fetch_iv_parts():
        iv_parts_col = getattr(db, "placement_interview_participants", None)
        if iv_parts_col is None:
            return []
        try:
            return [p async for p in iv_parts_col.find({"student_id": user_id})]
        except Exception:
            return []

    async def _fetch_offer():
        offers_col = getattr(db, "placement_offers", None)
        if offers_col is None:
            return None
        try:
            return await offers_col.find_one({"student_id": user_id})
        except Exception:
            return None

    (
        profile_doc,
        resumes,
        all_jobs,
        apps_count,
        saved_count,
        app_docs,
        ats_docs,
        ai_convs,
        iv_parts,
        offer_doc,
    ) = await asyncio.gather(
        db.user_profiles.find_one({"user_id": user_id}),
        _fetch_resumes(),
        _query_matched_jobs(current_user=current_user, db=db, auto_sync=False),
        db.applications.count_documents({"user_id": user_id}),
        db.saved_jobs.count_documents({"user_id": user_id}),
        _fetch_recent_apps(),
        _fetch_ats(),
        _fetch_ai_convs(),
        _fetch_iv_parts(),
        _fetch_offer(),
    )
    profile = profile_doc or {}
    completion = compute_profile_completion(current_user, profile)

    default_resume = resumes[0] if resumes else None
    latest_ats_score = default_resume.get("latest_ats_score") if default_resume else None

    extracted_skills: List[str] = []
    if default_resume:
        if default_resume.get("edited_resume"):
            rd = ResumeData.model_validate(default_resume["edited_resume"])
        elif default_resume.get("structured_resume_data"):
            rd = ResumeData.model_validate(default_resume["structured_resume_data"])
        else:
            rd = legacy_sections_to_resume_data(default_resume.get("sections") or {})
        extracted_skills = rd.technical_skills.flattened_unique()

    merged_skills = list(dict.fromkeys([*extracted_skills, *(profile.get("skills") or [])]))

    skill_gap_doc = None
    if default_resume:
        skill_gap_doc = await db.skill_gaps.find_one(
            {"user_id": user_id, "resume_id": str(default_resume["_id"])},
            sort=[("updated_at", -1)],
        )

    all_job_matches = [j for j in all_jobs if j.job_type != "Internship"]
    all_internship_matches = [j for j in all_jobs if j.job_type == "Internship"]
    rec_jobs = all_job_matches[:4]
    rec_internships = all_internship_matches[:4]

    recent_apps: List[RecentApplicationOut] = []
    upcoming_ivs: List[UpcomingInterviewItemOut] = []
    interviews_cnt = 0
    for app_doc in app_docs:
        ts = app_doc.get("applied_at") or app_doc.get("created_at")
        if len(recent_apps) < 4:
            recent_apps.append(
                RecentApplicationOut(
                    id=str(app_doc["_id"]),
                    job_title=str(app_doc.get("job_title") or "Opportunity"),
                    company_name=str(app_doc.get("company_name") or ""),
                    status=str(app_doc.get("status") or "Applied"),
                    application_type=str(app_doc.get("application_type") or "Job"),
                    applied_at=ts.isoformat() if hasattr(ts, "isoformat") else str(ts or ""),
                )
            )
        if str(app_doc.get("status") or "").lower().startswith("interview"):
            interviews_cnt += 1
        for iv in (app_doc.get("interviews") or []):
            if isinstance(iv, dict) and str(iv.get("status") or "").lower() not in ("completed", "cancelled"):
                upcoming_ivs.append(
                    UpcomingInterviewItemOut(
                        id=str(iv.get("id") or app_doc["_id"]),
                        title=str(iv.get("round_name") or iv.get("title") or app_doc.get("job_title") or "Interview"),
                        company_name=str(app_doc.get("company_name") or ""),
                        interview_date=str(iv.get("scheduled_date") or iv.get("date") or ""),
                        start_time=str(iv.get("start_time") or iv.get("time") or ""),
                        mode=str(iv.get("mode") or ""),
                        source="application",
                    )
                )

    # Campus placement interview records (real DB only)
    if iv_parts:
        interviews_cnt = max(interviews_cnt, len(iv_parts))
        iv_col = getattr(db, "placement_interviews", None)
        if iv_col is not None:
            try:
                for p in iv_parts[:5]:
                    iv_id = p.get("interview_id")
                    if not iv_id:
                        continue
                    try:
                        iv_oid = ObjectId(str(iv_id))
                    except Exception:
                        continue
                    iv_doc = await iv_col.find_one({"_id": iv_oid})
                    if iv_doc and str(iv_doc.get("status") or "").lower() not in ("completed", "cancelled"):
                        upcoming_ivs.append(
                            UpcomingInterviewItemOut(
                                id=str(iv_doc["_id"]),
                                title=str(iv_doc.get("title") or "Campus Interview"),
                                company_name=str(iv_doc.get("company_name") or ""),
                                interview_date=str(iv_doc.get("interview_date") or ""),
                                start_time=str(iv_doc.get("start_time") or ""),
                                mode=str(iv_doc.get("mode") or ""),
                                source="campus",
                            )
                        )
            except Exception:
                pass

    # Verified placement selection ONLY from authorized officer `placement_offers` collection
    verified_offer: Optional[VerifiedOfferOut] = None
    selection_status = "in_progress" if apps_count > 0 else "not_started"
    if offer_doc:
        st_raw = str(offer_doc.get("status") or "Selected")
        if st_raw.lower() in ("selected", "accepted", "offered", "placed"):
            ct = offer_doc.get("created_at") or offer_doc.get("updated_at")
            verified_offer = VerifiedOfferOut(
                company_name=str(offer_doc.get("company_name") or "Partner Company"),
                role=str(offer_doc.get("role") or offer_doc.get("job_title") or ""),
                package_display=str(offer_doc.get("package_display") or offer_doc.get("ctc") or ""),
                offer_status=st_raw,
                confirmed_at=ct.isoformat() if hasattr(ct, "isoformat") else str(ct or ""),
            )
            selection_status = "selected"

    # Real Recent Activity assembled from MongoDB documents
    activity: List[ActivityItemOut] = []
    for r in resumes[:3]:
        ts = r.get("updated_at") or r.get("created_at")
        activity.append(
            ActivityItemOut(
                id=f"res-{r['_id']}",
                title=f"Updated resume '{r.get('title', 'Resume')}'",
                category="resume",
                timestamp=ts.isoformat() if hasattr(ts, "isoformat") else str(ts or ""),
                badge=r.get("version", "v1.0"),
            )
        )

    for a in ats_docs:
        ts = a.get("created_at")
        activity.append(
            ActivityItemOut(
                id=f"ats-{a['_id']}",
                title="Completed Python ATS Diagnostic",
                category="ats",
                timestamp=ts.isoformat() if hasattr(ts, "isoformat") else str(ts or ""),
                badge=f"{a.get('overall_score', 0)}/100",
            )
        )

    for app_doc in app_docs[:3]:
        ts = app_doc.get("applied_at")
        activity.append(
            ActivityItemOut(
                id=f"app-{app_doc['_id']}",
                title=f"Applied: {app_doc.get('job_title')} @ {app_doc.get('company_name')}",
                category="application",
                timestamp=ts.isoformat() if hasattr(ts, "isoformat") else str(ts or ""),
                badge=app_doc.get("status", "Applied"),
            )
        )

    for conv in ai_convs:
        ts = conv.get("updated_at")
        activity.append(
            ActivityItemOut(
                id=f"ai-{conv['_id']}",
                title=f"AI Career Chat: {conv.get('title', 'Session')}",
                category="ai",
                timestamp=ts.isoformat() if hasattr(ts, "isoformat") else str(ts or ""),
                badge="AI Partner",
            )
        )

    activity.sort(key=lambda x: x.timestamp, reverse=True)

    return DashboardSummaryOut(
        full_name=current_user.get("full_name", "Student"),
        headline=profile.get("headline") or profile.get("program") or "",
        profile_completion=completion,
        resumes_count=len(resumes),
        latest_ats_score=latest_ats_score,
        default_resume_id=str(default_resume["_id"]) if default_resume else None,
        default_resume_title=default_resume.get("title") if default_resume else None,
        recommended_jobs=rec_jobs,
        recommended_internships=rec_internships,
        skill_progress=SkillProgressOut(
            skills_count=len(merged_skills),
            resume_skills=merged_skills[:12],
            missing_skills=(skill_gap_doc.get("missing_skills") or [])[:8] if skill_gap_doc else [],
            coverage_percentage=skill_gap_doc.get("coverage_percentage") if skill_gap_doc else None,
        ),
        recent_activity=activity[:6],
        applications_count=apps_count,
        saved_jobs_count=saved_count,
        total_jobs_matched=len(all_job_matches),
        total_internships_matched=len(all_internship_matches),
        interviews_count=interviews_cnt,
        selection_status=selection_status,
        verified_offer=verified_offer,
        recent_applications=recent_apps,
        upcoming_interviews=upcoming_ivs[:5],
    )


class NotificationItemOut(BaseModel):
    id: str
    title: str
    message: str = ""
    category: str = "opportunity"
    opportunity_id: Optional[str] = None
    application_id: Optional[str] = None
    drive_id: Optional[str] = None
    interview_id: Optional[str] = None
    announcement_id: Optional[str] = None
    is_read: bool = False
    created_at: str = ""


class NotificationsListOut(BaseModel):
    unread_count: int = 0
    items: List[NotificationItemOut] = Field(default_factory=list)


@router.get("/notifications", response_model=NotificationsListOut)
async def get_student_notifications(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    from app.services.applications_service import dispatch_due_application_notifications

    user_id = str(current_user["_id"])
    try:
        await dispatch_due_application_notifications(db, user_id)
    except Exception:
        pass
    raw_items = [
        n async for n in db.notifications.find({"user_id": user_id}).sort("created_at", -1).limit(30)
    ]
    out: List[NotificationItemOut] = []
    unread = 0
    for n in raw_items:
        is_rd = bool(n.get("is_read", False))
        if not is_rd:
            unread += 1
        ca = n.get("created_at")
        out.append(
            NotificationItemOut(
                id=str(n["_id"]),
                title=str(n.get("title") or "Notification"),
                message=str(n.get("message") or ""),
                category=str(n.get("category") or "opportunity"),
                opportunity_id=str(n["opportunity_id"]) if n.get("opportunity_id") else None,
                application_id=str(n["application_id"]) if n.get("application_id") else None,
                drive_id=str(n["drive_id"]) if n.get("drive_id") else None,
                interview_id=str(n["interview_id"]) if n.get("interview_id") else None,
                announcement_id=str(n["announcement_id"]) if n.get("announcement_id") else None,
                is_read=is_rd,
                created_at=ca.isoformat() if hasattr(ca, "isoformat") else str(ca or ""),
            )
        )
    return NotificationsListOut(unread_count=unread, items=out)


@router.patch("/notifications/{notification_id}/read", status_code=status.HTTP_200_OK)
async def mark_student_notification_read(
    notification_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    try:
        oid = ObjectId(notification_id)
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid notification ID.")
    res = await db.notifications.update_one(
        {"_id": oid, "user_id": user_id},
        {"$set": {"is_read": True}},
    )
    if getattr(res, "matched_count", 0) == 0:
        # InMemoryCollection fallback check
        existing = await db.notifications.find_one({"_id": oid, "user_id": user_id})
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    return {"id": notification_id, "is_read": True}


@router.post("/notifications/read-all", status_code=status.HTTP_200_OK)
async def mark_all_student_notifications_read(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    updated = 0
    try:
        async for n in db.notifications.find({"user_id": user_id, "is_read": False}):
            await db.notifications.update_one({"_id": n["_id"]}, {"$set": {"is_read": True}})
            updated += 1
    except Exception:
        pass
    return {"marked_read": updated}


@router.get("/placement-progress", response_model=PlacementProgressOut)
async def get_student_placement_progress(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Return real placement progress & timeline strictly from MongoDB records."""
    user_id = str(current_user["_id"])
    profile = await db.user_profiles.find_one({"user_id": user_id}) or {}

    resumes = [
        r async for r in db.resumes.find({"user_id": user_id}).sort([("is_default", -1), ("updated_at", -1)])
    ]
    default_resume = resumes[0] if resumes else None
    latest_ats = default_resume.get("latest_ats_score") if default_resume else None

    skills_list: List[str] = list(profile.get("skills") or [])
    if default_resume:
        try:
            rd = (
                ResumeData.model_validate(default_resume["edited_resume"])
                if default_resume.get("edited_resume")
                else ResumeData.model_validate(default_resume["structured_resume_data"])
                if default_resume.get("structured_resume_data")
                else legacy_sections_to_resume_data(default_resume.get("sections") or {})
            )
            skills_list.extend(rd.technical_skills.flattened_unique())
        except Exception:
            pass
    unique_skills = list(dict.fromkeys([str(s).strip() for s in skills_list if str(s).strip()]))

    skills_completed = 0
    prog_col = getattr(db, "skill_learning_progress", None)
    if prog_col is not None:
        try:
            skills_completed = await prog_col.count_documents({"user_id": user_id, "status": "completed"})
        except Exception:
            skills_completed = 0

    all_jobs = await _query_matched_jobs(current_user=current_user, db=db, auto_sync=False)
    jobs_matched = sum(1 for j in all_jobs if j.job_type != "Internship")
    internships_matched = sum(1 for j in all_jobs if j.job_type == "Internship")

    apps = [a async for a in db.applications.find({"user_id": user_id})]
    apps_count = len(apps)
    interviews_cnt = sum(
        1 for a in apps if str(a.get("status") or "").lower().startswith("interview")
    )

    iv_parts_col = getattr(db, "placement_interview_participants", None)
    if iv_parts_col is not None:
        try:
            campus_ivs = await iv_parts_col.count_documents({"student_id": user_id})
            interviews_cnt = max(interviews_cnt, campus_ivs)
        except Exception:
            pass

    # Verified selection ONLY from official placement officer `placement_offers` collection
    verified_offer: Optional[VerifiedOfferOut] = None
    is_selected = False
    offers_col = getattr(db, "placement_offers", None)
    if offers_col is not None:
        try:
            offer_doc = await offers_col.find_one({"student_id": user_id})
            if offer_doc and str(offer_doc.get("status") or "").lower() in (
                "selected",
                "accepted",
                "offered",
                "placed",
            ):
                ct = offer_doc.get("created_at") or offer_doc.get("updated_at")
                verified_offer = VerifiedOfferOut(
                    company_name=str(offer_doc.get("company_name") or "Partner Company"),
                    role=str(offer_doc.get("role") or offer_doc.get("job_title") or ""),
                    package_display=str(offer_doc.get("package_display") or offer_doc.get("ctc") or ""),
                    offer_status=str(offer_doc.get("status") or "Selected"),
                    confirmed_at=ct.isoformat() if hasattr(ct, "isoformat") else str(ct or ""),
                )
                is_selected = True
        except Exception:
            pass

    resume_ts = ""
    if default_resume:
        rt = default_resume.get("updated_at") or default_resume.get("created_at")
        resume_ts = rt.isoformat() if hasattr(rt, "isoformat") else str(rt or "")

    timeline = [
        PlacementTimelineStepOut(
            key="resume",
            label="Resume Built & Saved",
            status="completed" if default_resume else "pending",
            detail=(
                f"{default_resume.get('title', 'Resume')} ({default_resume.get('version', 'v1.0')})"
                if default_resume
                else "Upload or create your resume to begin."
            ),
            timestamp=resume_ts,
        ),
        PlacementTimelineStepOut(
            key="ats",
            label="ATS Diagnostic Check",
            status="completed" if isinstance(latest_ats, (int, float)) else ("in_progress" if default_resume else "pending"),
            detail=(
                f"Latest ATS score: {int(latest_ats)}/100"
                if isinstance(latest_ats, (int, float))
                else "Run ATS diagnostics inside Resume Workspace."
            ),
        ),
        PlacementTimelineStepOut(
            key="skills",
            label="Skills & Gap Readiness",
            status="completed" if unique_skills and skills_completed > 0 else ("in_progress" if unique_skills else "pending"),
            detail=f"{len(unique_skills)} skill(s) tracked • {skills_completed} gap skill(s) completed.",
        ),
        PlacementTimelineStepOut(
            key="matching",
            label="Opportunity Matching",
            status="completed" if (jobs_matched + internships_matched) > 0 else "pending",
            detail=f"{jobs_matched} job(s) and {internships_matched} internship(s) matched.",
        ),
        PlacementTimelineStepOut(
            key="applications",
            label="Applications Submitted",
            status="completed" if apps_count > 0 else "pending",
            detail=f"{apps_count} tracked application(s) submitted.",
        ),
        PlacementTimelineStepOut(
            key="interviews",
            label="Interviews",
            status="completed" if interviews_cnt > 0 else "pending",
            detail=f"{interviews_cnt} interview invitation(s) or round(s).",
        ),
        PlacementTimelineStepOut(
            key="selection",
            label="Verified Selection Status",
            status="completed" if is_selected else ("in_progress" if apps_count > 0 else "pending"),
            detail=(
                f"Verified selection at {verified_offer.company_name}"
                if is_selected and verified_offer
                else "Selection updates appear only after confirmation by an authorized placement officer."
            ),
            timestamp=verified_offer.confirmed_at if verified_offer else "",
        ),
    ]

    return PlacementProgressOut(
        resume_completion=bool(default_resume),
        resume_count=len(resumes),
        latest_resume_version=str(default_resume.get("version") or "v1.0") if default_resume else "",
        latest_ats_score=int(latest_ats) if isinstance(latest_ats, (int, float)) else None,
        skills_count=len(unique_skills),
        skills_completed_learning=skills_completed,
        jobs_matched=jobs_matched,
        internships_matched=internships_matched,
        applications_submitted=apps_count,
        interviews_attended=interviews_cnt,
        is_verified_selected=is_selected,
        selection_status="Selected" if is_selected else ("Active" if apps_count > 0 else "Getting Started"),
        verified_offer=verified_offer,
        timeline=timeline,
    )
