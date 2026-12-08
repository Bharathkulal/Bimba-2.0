"""
app/services/pipeline_service.py
--------------------------------
Post-Storage Resume Intelligence Pipeline:
  MongoDB Storage -> ATS Analysis -> Skill Gap Analysis -> Job Matching

Strict No-Fabrication Policy:
- Job Matching queries ONLY real documents from `db.jobs`. If `db.jobs` is empty,
  returns an empty list with an informative note rather than inventing fake jobs.
- Skill Gap Analysis compares user's real resume skills against active MongoDB job
  requirements or target role profile keywords.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.schemas.resume import (
    ATSAnalysisResponse,
    MatchedJobItem,
    PipelineSummaryResponse,
    PipelineStepStatus,
    ResumeData,
    SkillGapResult,
)
from app.services.ats_scorer import ROLE_KEYWORD_PROFILES, analyze_resume_ats, strip_html

logger = logging.getLogger(__name__)


async def run_skill_gap_analysis(
    db: AsyncIOMotorDatabase,
    user_id: str,
    resume_id: str,
    resume_data: ResumeData,
    target_role: str = "",
) -> SkillGapResult:
    """
    Compare candidate's resume skills against real MongoDB job postings (or target role requirements)
    and persist the result in `db.skill_gaps`.
    """
    current_skills = resume_data.technical_skills.flattened_unique()
    current_lower = {s.lower() for s in current_skills}

    # Gather full resume text to also catch skills demonstrated in projects/experience
    corpus_parts = [
        resume_data.summary_html,
        *(e.description_html for e in resume_data.experience),
        *(p.description_html for p in resume_data.projects),
        *(" ".join(p.tech_stack) for p in resume_data.projects),
    ]
    corpus_text = " ".join(strip_html(c)[0] for c in corpus_parts).lower()

    # Check active MongoDB jobs first
    target_skills_map: Dict[str, str] = {}
    role_filter = (target_role or resume_data.personal_info.headline or "").strip()

    jobs_cursor = db.jobs.find({"is_active": True}).limit(50)
    db_jobs = [doc async for doc in jobs_cursor]

    source_note = ""
    if db_jobs:
        # Aggregate required skills from active DB jobs (prioritizing role match if given)
        filtered_jobs = db_jobs
        if role_filter:
            rf = role_filter.lower()
            matching_title = [j for j in db_jobs if any(w in (j.get("title") or "").lower() for w in rf.split() if len(w) > 2)]
            if matching_title:
                filtered_jobs = matching_title
        for job in filtered_jobs:
            for sk in job.get("skills_required") or []:
                cleaned = str(sk).strip()
                if cleaned and cleaned.lower() not in target_skills_map:
                    target_skills_map[cleaned.lower()] = cleaned
        source_note = f"Benchmarked against {len(filtered_jobs)} active job posting(s) in MongoDB."
    elif role_filter:
        rf = role_filter.lower()
        for key, kws in ROLE_KEYWORD_PROFILES.items():
            if key in rf:
                for kw in kws:
                    target_skills_map[kw.lower()] = kw.title() if len(kw) > 3 else kw.upper()
        if target_skills_map:
            source_note = f"Benchmarked against core industry competency profile for '{role_filter}' (no active job postings in database)."
        else:
            source_note = f"No active job postings in MongoDB and no preset skill taxonomy matched '{role_filter}'."
    else:
        source_note = "No active job postings found in database and no Target Role specified yet."

    target_skills = list(target_skills_map.values())
    missing_skills: List[str] = []
    matched_count = 0

    for sk_lower, sk_label in target_skills_map.items():
        if sk_lower in current_lower or sk_lower in corpus_text:
            matched_count += 1
        else:
            missing_skills.append(sk_label)

    coverage = round((matched_count / len(target_skills)) * 100) if target_skills else 0

    result = SkillGapResult(
        target_role=role_filter,
        current_skills=current_skills,
        target_skills=target_skills,
        missing_skills=missing_skills,
        coverage_percentage=coverage,
        note=source_note,
    )

    now = datetime.now(timezone.utc)
    await db.skill_gaps.update_one(
        {"user_id": user_id, "resume_id": resume_id},
        {
            "$set": {
                "user_id": user_id,
                "resume_id": resume_id,
                **result.model_dump(),
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )
    return result


async def run_job_matching(
    db: AsyncIOMotorDatabase,
    resume_data: ResumeData,
) -> List[MatchedJobItem]:
    """
    Match candidate's canonical ResumeData against real active jobs in `db.jobs`.
    Returns sorted list of MatchedJobItem. Never invents fake jobs.
    """
    skills = resume_data.technical_skills.flattened_unique()
    skills_lower = {s.lower() for s in skills}
    corpus_parts = [
        resume_data.personal_info.headline,
        resume_data.summary_html,
        *(e.description_html for e in resume_data.experience),
        *(p.description_html for p in resume_data.projects),
        *(" ".join(p.tech_stack) for p in resume_data.projects),
    ]
    corpus_text = " ".join(strip_html(c)[0] for c in corpus_parts).lower()

    jobs_cursor = db.jobs.find({"is_active": True}).sort("posted_at", -1).limit(50)
    db_jobs = [doc async for doc in jobs_cursor]
    if not db_jobs:
        return []

    matches: List[MatchedJobItem] = []
    for job in db_jobs:
        req_skills = [str(s).strip() for s in (job.get("skills_required") or []) if str(s).strip()]
        if not req_skills:
            continue

        matched: List[str] = []
        missing: List[str] = []
        for sk in req_skills:
            sk_l = sk.lower()
            if sk_l in skills_lower or sk_l in corpus_text:
                matched.append(sk)
            else:
                missing.append(sk)

        pct = round((len(matched) / len(req_skills)) * 100)
        matches.append(
            MatchedJobItem(
                job_id=str(job["_id"]),
                title=str(job.get("title") or "Untitled Role"),
                company_name=str(job.get("company_name") or job.get("company") or ""),
                location=str(job.get("location") or ""),
                match_percentage=pct,
                matched_skills=matched,
                missing_skills=missing,
                source="mongodb_jobs",
            )
        )

    matches.sort(key=lambda m: (-m.match_percentage, len(m.missing_skills)))
    return matches[:15]


async def execute_post_storage_pipeline(
    db: AsyncIOMotorDatabase,
    user_id: str,
    resume_id: str,
    resume_data: ResumeData,
    target_role: str = "",
    original_text: str = "",
    job_description: Optional[str] = None,
    existing_steps: Optional[Dict[str, PipelineStepStatus]] = None,
) -> PipelineSummaryResponse:
    """
    Runs ATS Analysis -> Skill Gap Analysis -> Job Matching and updates `db.resumes`
    with real processing statuses and latest ATS score.
    """
    steps: Dict[str, PipelineStepStatus] = dict(existing_steps or {})
    now_iso = datetime.now(timezone.utc).isoformat()

    # 1. ATS Analysis
    ats_res: ATSAnalysisResponse = analyze_resume_ats(
        resume_id=resume_id,
        user_id=user_id,
        resume_data=resume_data,
        target_role=target_role,
        job_description=job_description,
        original_text=original_text,
    )
    ats_doc = {
        "user_id": user_id,
        "resume_id": resume_id,
        "overall_score": ats_res.overall_score,
        "keyword_score": ats_res.breakdown.get("keyword_coverage", ats_res.breakdown.get("keyword_match", 0)),
        "formatting_score": ats_res.breakdown.get("formatting_compatibility", ats_res.breakdown.get("formatting", 0)),
        "impact_score": ats_res.breakdown.get("experience_project_quality", ats_res.breakdown.get("impact_metrics", 0)),
        "breakdown": ats_res.breakdown,
        "category_details": [cd.model_dump() for cd in ats_res.category_details],
        "fresher_evaluated": ats_res.fresher_evaluated,
        "repeated_phrases": ats_res.repeated_phrases,
        "weak_verbs_found": ats_res.weak_verbs_found,
        "matched_keywords": ats_res.matched_keywords,
        "missing_keywords": ats_res.missing_keywords,
        "skills_analysis": ats_res.skills_analysis,
        "formatting_issues": [fi.model_dump() for fi in ats_res.formatting_issues],
        "strengths": ats_res.strengths,
        "suggested_improvements": [s.model_dump() for s in ats_res.improvement_suggestions],
        "target_role_used": ats_res.target_role_used,
        "metrics": ats_res.metrics,
        "created_at": datetime.now(timezone.utc),
    }
    inserted_ats = await db.ats_analysis.insert_one(ats_doc)
    ats_res.id = str(inserted_ats.inserted_id)

    steps["ats_analysis"] = PipelineStepStatus(
        status="completed",
        detail=f"Python ATS analysis computed score: {ats_res.overall_score}/100.",
        timestamp=now_iso,
    )

    # 2. Skill Gap Analysis
    skill_gap = await run_skill_gap_analysis(
        db=db,
        user_id=user_id,
        resume_id=resume_id,
        resume_data=resume_data,
        target_role=target_role,
    )
    steps["skill_gap_analysis"] = PipelineStepStatus(
        status="completed",
        detail=skill_gap.note,
        timestamp=now_iso,
    )

    # 3. Job Matching
    matched_jobs = await run_job_matching(db=db, resume_data=resume_data)
    steps["job_matching"] = PipelineStepStatus(
        status="completed" if matched_jobs else "skipped",
        detail=(
            f"Matched against {len(matched_jobs)} active MongoDB job(s)."
            if matched_jobs
            else "No active jobs in MongoDB collection to match yet."
        ),
        timestamp=now_iso,
    )

    from bson import ObjectId
    await db.resumes.update_one(
        {"_id": ObjectId(resume_id), "user_id": user_id},
        {
            "$set": {
                "latest_ats_score": ats_res.overall_score,
                "processing_status": "completed",
                "processing_steps": {k: v.model_dump() for k, v in steps.items()},
                "updated_at": datetime.now(timezone.utc),
            }
        },
    )

    return PipelineSummaryResponse(
        resume_id=resume_id,
        ats_analysis=ats_res,
        skill_gap=skill_gap,
        matched_jobs=matched_jobs,
        processing_steps=steps,
    )
