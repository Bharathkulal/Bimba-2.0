"""
app/api/v1/endpoints/jobs.py
----------------------------
Real Jobs & Internships API backed by MongoDB (`db.jobs`, `db.saved_jobs`,
`db.applications`) and live public job aggregators (Remotive, Arbeitnow, The Muse).

Strict No-Fabrication Policy:
- Never generates fake job postings or fake companies.
- Calculates skill match % from the authenticated user's actual resume & profile skills.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set

import httpx
from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel, Field

from app.api.v1.endpoints.auth import get_current_user
from app.db.mongodb import get_database
from app.schemas.resume import ResumeData, legacy_sections_to_resume_data
from app.services.ats_scorer import KNOWN_TECH_KEYWORDS, strip_html

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/jobs", tags=["Jobs & Internships"])


class JobOut(BaseModel):
    id: str
    title: str
    company_name: str
    location: str
    job_type: str  # "Full-Time" | "Internship" | "Contract"
    work_mode: str  # "Remote" | "Hybrid" | "On-site"
    salary: str = ""
    description: str = ""
    skills_required: List[str] = Field(default_factory=list)
    external_url: str = ""
    source: str = "mongodb"
    posted_at: str = ""
    match_percentage: Optional[int] = None
    matched_skills: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    is_saved: bool = False
    is_applied: bool = False
    application_status: Optional[str] = None


class JobSyncResponse(BaseModel):
    fetched_count: int
    upserted_count: int
    sources_succeeded: List[str]
    sources_failed: List[str]


class ApplyRequest(BaseModel):
    resume_id: Optional[str] = None
    notes: str = ""


def _resolve_oid(val: str) -> ObjectId:
    try:
        return ObjectId(val)
    except (InvalidId, Exception):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid job ID.")


def _extract_skills_from_text(text: str, explicit_tags: Optional[List[str]] = None) -> List[str]:
    found: List[str] = []
    seen: Set[str] = set()
    for tag in explicit_tags or []:
        t = str(tag).strip()
        if t and len(t) <= 32 and t.lower() not in seen:
            seen.add(t.lower())
            found.append(t)

    lower = (text or "").lower()
    for kw in sorted(KNOWN_TECH_KEYWORDS):
        if kw in seen:
            continue
        pattern = r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])"
        if re.search(pattern, lower):
            seen.add(kw)
            found.append(kw.upper() if len(kw) <= 3 else kw.title())
    return found[:12]


def _clean_html_summary(raw_html: str) -> str:
    txt, _ = strip_html(raw_html or "")
    return txt[:1800]


async def _get_user_skill_corpus(db: AsyncIOMotorDatabase, user_id: str) -> tuple[Set[str], str]:
    skills_lower: Set[str] = set()
    corpus_parts: List[str] = []

    profile = await db.user_profiles.find_one({"user_id": user_id}) or {}
    for sk in profile.get("skills") or []:
        s = str(sk).strip().lower()
        if s:
            skills_lower.add(s)

    resume_doc = await db.resumes.find_one(
        {"user_id": user_id},
        sort=[("is_default", -1), ("updated_at", -1)],
    )
    if resume_doc:
        if resume_doc.get("edited_resume"):
            rd = ResumeData.model_validate(resume_doc["edited_resume"])
        elif resume_doc.get("structured_resume_data"):
            rd = ResumeData.model_validate(resume_doc["structured_resume_data"])
        else:
            rd = legacy_sections_to_resume_data(resume_doc.get("sections") or {})

        for sk in rd.technical_skills.flattened_unique():
            skills_lower.add(sk.lower())
        corpus_parts.append(rd.personal_info.headline)
        corpus_parts.append(strip_html(rd.summary_html)[0])
        for exp in rd.experience:
            corpus_parts.append(strip_html(exp.description_html)[0])
        for proj in rd.projects:
            corpus_parts.append(" ".join(proj.tech_stack))
            corpus_parts.append(strip_html(proj.description_html)[0])

    return skills_lower, " ".join(corpus_parts).lower()


async def _fetch_live_jobs_from_apis() -> tuple[List[dict], List[str], List[str]]:
    """
    Fetch genuine open positions from public no-auth job board APIs:
      1. Remotive (Software/Tech remote jobs)
      2. Arbeitnow (Tech jobs & internships)
    """
    collected: List[dict] = []
    succeeded: List[str] = []
    failed: List[str] = []
    now = datetime.now(timezone.utc)

    async with httpx.AsyncClient(timeout=12.0) as client:
        # 1. Remotive API
        try:
            r = await client.get("https://remotive.com/api/remote-jobs", params={"limit": 30})
            if r.status_code == 200:
                items = r.json().get("jobs") or []
                for item in items[:30]:
                    title = str(item.get("title") or "").strip()
                    company = str(item.get("company_name") or "").strip()
                    url = str(item.get("url") or "").strip()
                    if not title or not company or not url:
                        continue
                    desc = _clean_html_summary(item.get("description") or "")
                    jtype_raw = str(item.get("job_type") or "").lower()
                    job_type = "Internship" if ("intern" in title.lower() or "intern" in jtype_raw) else "Full-Time"
                    skills = _extract_skills_from_text(f"{title} {desc}", item.get("tags"))
                    collected.append({
                        "external_id": f"remotive:{item.get('id')}",
                        "title": title,
                        "company_name": company,
                        "location": str(item.get("candidate_required_location") or "Worldwide"),
                        "job_type": job_type,
                        "work_mode": "Remote",
                        "salary": str(item.get("salary") or ""),
                        "description": desc,
                        "skills_required": skills,
                        "external_url": url,
                        "source": "Remotive",
                        "is_active": True,
                        "posted_at": now,
                    })
                succeeded.append("Remotive")
            else:
                failed.append(f"Remotive HTTP {r.status_code}")
        except Exception as exc:
            failed.append(f"Remotive ({exc})")

        # 2. Arbeitnow API
        try:
            r = await client.get("https://www.arbeitnow.com/api/job-board-api")
            if r.status_code == 200:
                items = r.json().get("data") or []
                for item in items[:30]:
                    title = str(item.get("title") or "").strip()
                    company = str(item.get("company_name") or "").strip()
                    url = str(item.get("url") or "").strip()
                    if not title or not company or not url:
                        continue
                    desc = _clean_html_summary(item.get("description") or "")
                    types = " ".join(item.get("job_types") or []).lower()
                    is_intern = "intern" in title.lower() or "intern" in types or "werkstudent" in types
                    is_remote = bool(item.get("remote"))
                    skills = _extract_skills_from_text(f"{title} {desc}", item.get("tags"))
                    collected.append({
                        "external_id": f"arbeitnow:{item.get('slug')}",
                        "title": title,
                        "company_name": company,
                        "location": str(item.get("location") or ("Remote" if is_remote else "On-site")),
                        "job_type": "Internship" if is_intern else "Full-Time",
                        "work_mode": "Remote" if is_remote else "On-site",
                        "salary": "",
                        "description": desc,
                        "skills_required": skills,
                        "external_url": url,
                        "source": "Arbeitnow",
                        "is_active": True,
                        "posted_at": now,
                    })
                succeeded.append("Arbeitnow")
            else:
                failed.append(f"Arbeitnow HTTP {r.status_code}")
        except Exception as exc:
            failed.append(f"Arbeitnow ({exc})")

    return collected, succeeded, failed


@router.post("/sync", response_model=JobSyncResponse)
async def sync_live_jobs(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Fetch genuine postings from live job board APIs and upsert into MongoDB `db.jobs`."""
    jobs, succeeded, failed = await _fetch_live_jobs_from_apis()
    if not jobs and failed:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to fetch live job feeds: {'; '.join(failed)}",
        )

    upserted = 0
    for j in jobs:
        ext_id = j["external_id"]
        existing = await db.jobs.find_one({"external_id": ext_id})
        if existing:
            await db.jobs.update_one({"_id": existing["_id"]}, {"$set": j})
        else:
            await db.jobs.insert_one(j)
            upserted += 1

    return JobSyncResponse(
        fetched_count=len(jobs),
        upserted_count=upserted,
        sources_succeeded=succeeded,
        sources_failed=failed,
    )


@router.get("/", response_model=List[JobOut])
async def list_jobs(
    q: Optional[str] = Query(None),
    job_type: Optional[str] = Query(None),  # Full-Time | Internship
    work_mode: Optional[str] = Query(None),  # Remote | Hybrid | On-site
    location: Optional[str] = Query(None),
    saved_only: bool = Query(False),
    applied_only: bool = Query(False),
    auto_sync: bool = Query(False),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])

    # Optionally trigger initial live sync if DB is empty and caller opted in
    if auto_sync:
        count = await db.jobs.count_documents({"is_active": True})
        if count == 0:
            try:
                jobs_list, _, _ = await _fetch_live_jobs_from_apis()
                for j in jobs_list:
                    if not await db.jobs.find_one({"external_id": j["external_id"]}):
                        await db.jobs.insert_one(j)
            except Exception as exc:
                logger.warning("Auto job sync skipped: %s", exc)

    skills_lower, corpus_text = await _get_user_skill_corpus(db, user_id)

    saved_ids: Set[str] = set()
    async for s in db.saved_jobs.find({"user_id": user_id}):
        saved_ids.add(str(s.get("job_id")))

    app_map: Dict[str, str] = {}
    async for a in db.applications.find({"user_id": user_id}):
        app_map[str(a.get("job_id"))] = str(a.get("status") or "Applied")

    results: List[JobOut] = []
    cursor = db.jobs.find({"is_active": True}).sort("posted_at", -1).limit(120)

    q_lower = (q or "").strip().lower()
    loc_lower = (location or "").strip().lower()

    async for doc in cursor:
        jid = str(doc["_id"])
        title = str(doc.get("title") or "")
        company = str(doc.get("company_name") or doc.get("company") or "")
        loc = str(doc.get("location") or "")
        jtype = str(doc.get("job_type") or "Full-Time")
        wmode = str(doc.get("work_mode") or ("Remote" if "remote" in loc.lower() else "On-site"))
        req_skills = [str(s).strip() for s in (doc.get("skills_required") or []) if str(s).strip()]

        is_saved = jid in saved_ids
        app_status = app_map.get(jid)
        is_applied = app_status is not None

        if saved_only and not is_saved:
            continue
        if applied_only and not is_applied:
            continue
        if job_type and job_type.lower() != "all" and jtype.lower() != job_type.lower():
            continue
        if work_mode and work_mode.lower() != "all" and wmode.lower() != work_mode.lower():
            continue
        if loc_lower and loc_lower not in loc.lower():
            continue
        if q_lower:
            haystack = f"{title} {company} {loc} {' '.join(req_skills)} {doc.get('description', '')}".lower()
            if q_lower not in haystack:
                continue

        matched: List[str] = []
        missing: List[str] = []
        match_pct: Optional[int] = None
        if req_skills and (skills_lower or corpus_text):
            for sk in req_skills:
                skl = sk.lower()
                if skl in skills_lower or skl in corpus_text:
                    matched.append(sk)
                else:
                    missing.append(sk)
            match_pct = round((len(matched) / len(req_skills)) * 100)

        posted_at = doc.get("posted_at")
        results.append(
            JobOut(
                id=jid,
                title=title,
                company_name=company,
                location=loc,
                job_type=jtype,
                work_mode=wmode,
                salary=str(doc.get("salary") or ""),
                description=str(doc.get("description") or ""),
                skills_required=req_skills,
                external_url=str(doc.get("external_url") or ""),
                source=str(doc.get("source") or "mongodb"),
                posted_at=posted_at.isoformat() if hasattr(posted_at, "isoformat") else str(posted_at or ""),
                match_percentage=match_pct,
                matched_skills=matched,
                missing_skills=missing,
                is_saved=is_saved,
                is_applied=is_applied,
                application_status=app_status,
            )
        )

    results.sort(key=lambda item: (-(item.match_percentage if item.match_percentage is not None else -1), item.title))
    return results


@router.post("/{job_id}/save", status_code=status.HTTP_201_CREATED)
async def save_job(
    job_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    job = await db.jobs.find_one({"_id": _resolve_oid(job_id)})
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")

    await db.saved_jobs.update_one(
        {"user_id": user_id, "job_id": job_id},
        {"$set": {"user_id": user_id, "job_id": job_id, "saved_at": datetime.now(timezone.utc)}},
        upsert=True,
    )
    return {"saved": True, "job_id": job_id}


@router.delete("/{job_id}/save", status_code=status.HTTP_200_OK)
async def unsave_job(
    job_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    await db.saved_jobs.delete_one({"user_id": user_id, "job_id": job_id})
    return {"saved": False, "job_id": job_id}


@router.post("/{job_id}/apply", status_code=status.HTTP_201_CREATED)
async def apply_to_job(
    job_id: str,
    payload: Optional[ApplyRequest] = None,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    job = await db.jobs.find_one({"_id": _resolve_oid(job_id)})
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")

    now = datetime.now(timezone.utc)
    await db.applications.update_one(
        {"user_id": user_id, "job_id": job_id},
        {
            "$set": {
                "user_id": user_id,
                "job_id": job_id,
                "job_title": job.get("title", ""),
                "company_name": job.get("company_name", ""),
                "resume_id": payload.resume_id if payload else None,
                "notes": payload.notes if payload else "",
                "status": "Applied",
                "applied_at": now,
            }
        },
        upsert=True,
    )
    return {"applied": True, "job_id": job_id, "status": "Applied"}
