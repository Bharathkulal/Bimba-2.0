"""
app/api/v1/endpoints/skill_analysis.py
--------------------------------------
Dedicated AI Skill Gap Analysis & Learning Progress Tracker endpoints:
  GET   /api/v1/skill-analysis/           — compare student skills vs real target jobs
  POST  /api/v1/skill-analysis/recommend  — AI learning roadmap via Gemini -> Groq -> OpenRouter
  PATCH /api/v1/skill-analysis/progress   — persist per-skill learning progress in MongoDB

Strict No-Fabrication Policy:
  - Uses ONLY the student's actual resume/profile skills and real MongoDB job records.
  - Never claims that learning a skill guarantees selection.
"""
from __future__ import annotations

import logging
import re
from collections import Counter
from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel, Field

from app.api.v1.endpoints.auth import get_current_user
from app.db.mongodb import get_database
from app.services.ai_service import AIGatewayUnavailableError, ai_gateway
from app.services.job_matching_engine import (
    canonical_skill,
    extract_resume_intelligence,
    load_active_user_resume_doc,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/skill-analysis", tags=["Skill Gap Analysis"])


class MissingSkillItem(BaseModel):
    skill: str
    demand_count: int = 0
    priority: Literal["high", "medium", "low"] = "medium"
    status: Literal["not_started", "in_progress", "completed"] = "not_started"
    category: Literal["missing", "partial"] = "missing"


class SkillRecommendationOut(BaseModel):
    skill: str
    target_role: str = ""
    meaning: str
    why_important: str
    learn_first: List[str] = Field(default_factory=list)
    roadmap: List[str] = Field(default_factory=list)
    project_idea: str
    source: str = "ai"  # "ai" | "guidance"
    provider: Optional[str] = None
    disclaimer: str = "Learning this skill strengthens readiness but does not guarantee job selection."


class SkillAnalysisOut(BaseModel):
    target_role: str = ""
    available_roles: List[str] = Field(default_factory=list)
    has_resume: bool = False
    resume_title: str = ""
    resume_version: str = ""
    jobs_analyzed: int = 0
    existing_skills: List[str] = Field(default_factory=list)
    partial_skills: List[MissingSkillItem] = Field(default_factory=list)
    missing_skills: List[MissingSkillItem] = Field(default_factory=list)
    recommended_skills: List[str] = Field(default_factory=list)
    coverage_percentage: Optional[int] = None
    completed_learning_count: int = 0
    in_progress_learning_count: int = 0
    disclaimer: str = "Skill gap comparisons use your saved resume/profile and real job listings currently in MongoDB."


class SkillRecommendRequest(BaseModel):
    skill: str = Field(..., min_length=1, max_length=80)
    target_role: str = Field("", max_length=120)


class SkillProgressRequest(BaseModel):
    skill: str = Field(..., min_length=1, max_length=80)
    status: Literal["not_started", "in_progress", "completed"]


def _skill_key(name: str) -> str:
    return re.sub(r"\s+", " ", str(name or "").strip().lower())


def _tokens(val: str) -> set[str]:
    return {t for t in re.split(r"[^a-z0-9+#.]+", val.lower()) if len(t) >= 2}


def _priority_from_count(count: int, total_jobs: int) -> Literal["high", "medium", "low"]:
    if total_jobs <= 0:
        return "medium"
    ratio = count / total_jobs
    if count >= 3 or ratio >= 0.4:
        return "high"
    if count >= 2 or ratio >= 0.2:
        return "medium"
    return "low"


@router.get("", response_model=SkillAnalysisOut)
@router.get("/", response_model=SkillAnalysisOut, include_in_schema=False)
async def get_skill_analysis(
    target_role: str = Query("", max_length=120),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    profile = await db.user_profiles.find_one({"user_id": user_id}) or {}
    resume_doc = await load_active_user_resume_doc(db, user_id)

    # Extract current verified skills from resume + profile
    intel, resume_data, cand_canon, _corpus = extract_resume_intelligence(
        resume_doc, profile=profile, preferences=None
    )

    existing_display: List[str] = []
    seen_existing: set[str] = set()
    raw_skills = list(getattr(intel, "skills", []) or []) + list(profile.get("skills") or [])
    if resume_data and hasattr(resume_data, "technical_skills"):
        raw_skills.extend(resume_data.technical_skills.flattened_unique())
    for sk in raw_skills:
        clean = str(sk or "").strip()
        ck = _skill_key(clean)
        if clean and ck and ck not in seen_existing:
            seen_existing.add(ck)
            existing_display.append(clean)

    existing_canon_set = {canonical_skill(s) for s in existing_display if canonical_skill(s)} | set(cand_canon or [])
    existing_token_set: set[str] = set()
    for s in existing_display:
        existing_token_set.update(_tokens(s))

    # Load persisted learning progress
    progress_map: Dict[str, str] = {}
    progress_col = getattr(db, "skill_learning_progress", None)
    if progress_col is not None:
        async for pdoc in progress_col.find({"user_id": user_id}):
            sk = _skill_key(pdoc.get("skill_key") or pdoc.get("skill") or "")
            st = str(pdoc.get("status") or "not_started")
            if sk and st in ("not_started", "in_progress", "completed"):
                progress_map[sk] = st

    # Load real job postings to derive role options and real demand frequencies
    all_jobs: List[dict] = []
    async for j in db.jobs.find({"is_active": True}).limit(250):
        all_jobs.append(j)
    if not all_jobs:
        async for j in db.jobs.find({}).limit(250):
            all_jobs.append(j)

    role_counts: Counter[str] = Counter()
    for j in all_jobs:
        title = str(j.get("title") or "").strip()
        if title:
            role_counts[title] += 1
    available_roles = [r for r, _ in role_counts.most_common(12)]

    # Pick effective target role (query -> profile career_interests -> resume target_role -> top job role)
    interests = [str(x).strip() for x in (profile.get("career_interests") or []) if str(x).strip()]
    effective_role = (
        target_role.strip()
        or (interests[0] if interests else "")
        or (str(resume_doc.get("target_role") or "").strip() if resume_doc else "")
        or (available_roles[0] if available_roles else "")
    )

    # Filter relevant jobs for target role when specified; otherwise compare against all active jobs
    role_tokens = _tokens(effective_role)
    relevant_jobs: List[dict] = []
    if role_tokens:
        for j in all_jobs:
            title_l = str(j.get("title") or "").lower()
            if any(tok in title_l for tok in role_tokens):
                relevant_jobs.append(j)
    if not relevant_jobs:
        relevant_jobs = all_jobs

    # Count real demanded skills from MongoDB job records
    demand_counter: Counter[str] = Counter()
    display_case: Dict[str, str] = {}
    for j in relevant_jobs:
        for sk in (j.get("skills_required") or []):
            clean = str(sk or "").strip()
            ck = canonical_skill(clean)
            if not clean or not ck:
                continue
            demand_counter[ck] += 1
            if ck not in display_case:
                display_case[ck] = clean

    missing_items: List[MissingSkillItem] = []
    partial_items: List[MissingSkillItem] = []
    matched_count = 0
    total_demanded = len(demand_counter)

    for ck, count in demand_counter.most_common(30):
        name = display_case.get(ck, ck)
        sk_status = progress_map.get(_skill_key(name), "not_started")
        if ck in existing_canon_set:
            matched_count += 1
            continue

        # Partial match if skill shares meaningful token(s) with an existing student skill
        req_toks = _tokens(name)
        is_partial = bool(req_toks and (req_toks & existing_token_set))
        item = MissingSkillItem(
            skill=name,
            demand_count=int(count),
            priority=_priority_from_count(int(count), len(relevant_jobs)),
            status=sk_status,  # type: ignore[arg-type]
            category="partial" if is_partial else "missing",
        )
        if is_partial:
            partial_items.append(item)
        else:
            missing_items.append(item)

    # Also merge saved pipeline skill_gaps if jobs collection has zero tagged skills
    if total_demanded == 0 and resume_doc:
        sg_doc = await db.skill_gaps.find_one(
            {"user_id": user_id, "resume_id": str(resume_doc["_id"])},
            sort=[("updated_at", -1)],
        )
        if sg_doc:
            for ms in (sg_doc.get("missing_skills") or [])[:15]:
                clean = str(ms or "").strip()
                if clean and canonical_skill(clean) not in existing_canon_set:
                    missing_items.append(
                        MissingSkillItem(
                            skill=clean,
                            demand_count=1,
                            priority="medium",
                            status=progress_map.get(_skill_key(clean), "not_started"),  # type: ignore[arg-type]
                            category="missing",
                        )
                    )

    coverage_pct: Optional[int] = None
    if total_demanded > 0:
        coverage_pct = min(100, int(round((matched_count / total_demanded) * 100)))

    completed_cnt = sum(1 for v in progress_map.values() if v == "completed")
    in_prog_cnt = sum(1 for v in progress_map.values() if v == "in_progress")
    recommended = [m.skill for m in (missing_items[:6] + partial_items[:4])]

    return SkillAnalysisOut(
        target_role=effective_role,
        available_roles=available_roles,
        has_resume=bool(resume_doc),
        resume_title=str(resume_doc.get("title") or "") if resume_doc else "",
        resume_version=str(resume_doc.get("version") or "v1.0") if resume_doc else "",
        jobs_analyzed=len(relevant_jobs),
        existing_skills=existing_display,
        partial_skills=partial_items[:15],
        missing_skills=missing_items[:20],
        recommended_skills=recommended,
        coverage_percentage=coverage_pct,
        completed_learning_count=completed_cnt,
        in_progress_learning_count=in_prog_cnt,
    )


@router.post("/recommend", response_model=SkillRecommendationOut)
async def generate_skill_recommendation(
    payload: SkillRecommendRequest,
    _current_user: dict = Depends(get_current_user),
):
    skill = payload.skill.strip()
    role = payload.target_role.strip() or "your target role"

    sys_prompt = (
        "You are a factual technical career mentor. Provide concise, practical learning guidance "
        "in strict JSON with keys: meaning (string), why_important (string), learn_first (array of 3 strings), "
        "roadmap (array of 4 ordered step strings), project_idea (string). "
        "Do NOT claim that learning this skill guarantees getting hired or selected."
    )
    user_prompt = f"Skill to learn: {skill}\nTarget role: {role}"

    try:
        parsed, ai_res = await ai_gateway.generate_json(
            system_prompt=sys_prompt,
            user_prompt=user_prompt,
        )
        return SkillRecommendationOut(
            skill=skill,
            target_role=role,
            meaning=str(parsed.get("meaning") or f"{skill} is a technical skill referenced in {role} listings."),
            why_important=str(
                parsed.get("why_important")
                or f"Employers hiring for {role} frequently list {skill} among role requirements."
            ),
            learn_first=[str(x).strip() for x in (parsed.get("learn_first") or []) if str(x).strip()][:5],
            roadmap=[str(x).strip() for x in (parsed.get("roadmap") or []) if str(x).strip()][:6],
            project_idea=str(
                parsed.get("project_idea")
                or f"Build a small, documented portfolio project demonstrating core {skill} concepts."
            ),
            source="ai",
            provider=ai_res.provider,
        )
    except AIGatewayUnavailableError:
        return SkillRecommendationOut(
            skill=skill,
            target_role=role,
            meaning=f"{skill} appears as a requested skill in listings related to {role}.",
            why_important=(
                f"Building practical familiarity with {skill} helps close gaps between your current profile and listed role requirements."
            ),
            learn_first=[
                f"Core fundamentals and terminology of {skill}",
                f"Official documentation and minimal hands-on examples for {skill}",
                f"Common workflows pairing {skill} with your existing skills",
            ],
            roadmap=[
                f"Study core concepts and complete a quickstart tutorial for {skill}.",
                "Practice small exercises covering real-world scenarios.",
                f"Build one focused project using {skill} and document it clearly.",
                "Add verified project evidence to your resume once complete.",
            ],
            project_idea=f"Create a minimal end-to-end mini-project using {skill} and publish the README and learnings.",
            source="guidance",
            provider=None,
        )


@router.patch("/progress", status_code=status.HTTP_200_OK)
async def update_skill_learning_progress(
    payload: SkillProgressRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    clean_skill = payload.skill.strip()
    sk_key = _skill_key(clean_skill)
    if not sk_key:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Valid skill name is required.")

    now = datetime.now(timezone.utc)
    await db.skill_learning_progress.update_one(
        {"user_id": user_id, "skill_key": sk_key},
        {
            "$set": {
                "user_id": user_id,
                "skill_key": sk_key,
                "skill": clean_skill,
                "status": payload.status,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )
    return {"skill": clean_skill, "status": payload.status, "updated_at": now.isoformat()}
