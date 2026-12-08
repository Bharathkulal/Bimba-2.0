"""
app/services/job_matching_engine.py
-------------------------------------
Phase 6 Resume Intelligence Engine & Transparent 5-Category Job Matching Engine.

5 Weighted Scoring Categories (Total = 100, configurable):
  1. Technical Skills Match          (35 pts)
  2. Education Match                 (15 pts)
  3. Experience / Project Relevance  (20 pts)
  4. Career Preference Match         (15 pts)
  5. Experience Level Compatibility  (15 pts)

Core Integrity Rules:
  - Only use verified information present in the user's approved/edited resume (& explicit profile).
  - Never assume a user knows a skill just because it appears in a job description.
  - Keep inferred career interests strictly separate from verified qualifications.
  - Never automatically reject students/freshers for lacking full-time experience if an
    opportunity is an internship, fresher-friendly, or entry-level listing.
  - Never recommend adding skills the user does not possess.
"""
from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional, Set, Tuple

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.schemas.jobs import (
    AIJobDeepAnalysisResponse,
    CareerPreferencesPayload,
    CategorizedResumeSkills,
    DEFAULT_MATCH_WEIGHTS,
    MatchExplanationOut,
    MatchScoreCategoryDetail,
    ResumeEducationSignal,
    ResumeExperienceSignal,
    ResumeIntelligenceOut,
    ResumeProjectSignal,
)
from app.schemas.resume import ResumeData, legacy_sections_to_resume_data
from app.services.ai_service import AIGatewayUnavailableError, ai_gateway
from app.services.ats_scorer import strip_html

logger = logging.getLogger(__name__)

_SKILL_ALIASES: Dict[str, str] = {
    "js": "javascript",
    "ts": "typescript",
    "py": "python",
    "postgres": "postgresql",
    "mongo": "mongodb",
    "reactjs": "react",
    "react.js": "react",
    "nodejs": "node.js",
    "node": "node.js",
    "nextjs": "next.js",
    "ml": "machine learning",
    "dl": "deep learning",
    "cv": "computer vision",
    "genai": "llm",
    "k8s": "kubernetes",
    "rest api": "rest",
    "restful": "rest",
    "scikit learn": "scikit-learn",
    "sklearn": "scikit-learn",
    "tailwind": "tailwind css",
    "tailwindcss": "tailwind css",
    "huggingface": "hugging face",
    "powerbi": "power bi",
}

_LANGUAGE_SET = {
    "python", "java", "javascript", "typescript", "c", "c++", "c#", "go", "rust",
    "kotlin", "swift", "php", "ruby", "scala", "r", "bash", "powershell", "html", "css",
}
_AI_ML_SET = {
    "ai", "ml", "machine learning", "deep learning", "nlp", "llm", "rag", "langchain",
    "pytorch", "tensorflow", "scikit-learn", "opencv", "spacy", "hugging face",
    "transformers", "computer vision", "mlops", "openai", "gemini", "pandas", "numpy",
    "matplotlib", "seaborn", "plotly", "streamlit", "gradio",
}
_DATABASE_SET = {
    "sql", "nosql", "mongodb", "postgresql", "mysql", "redis", "elasticsearch",
    "pinecone", "chromadb", "supabase", "firebase", "snowflake",
}
_CLOUD_SET = {
    "aws", "azure", "gcp", "docker", "kubernetes", "terraform", "ansible",
    "vercel", "netlify", "ci/cd", "github actions", "jenkins", "linux",
}
_FRAMEWORK_SET = {
    "react", "next.js", "vue", "angular", "node.js", "express", "fastapi", "django",
    "flask", "spring boot", "pydantic", "tailwind css", "redux", "zustand",
}


def canonical_skill(skill: str) -> str:
    s = re.sub(r"\s+", " ", (skill or "").strip().lower())
    return _SKILL_ALIASES.get(s, s)


def _skill_matches_candidate(job_skill: str, candidate_canon_skills: Set[str], candidate_corpus: str) -> bool:
    c_job = canonical_skill(job_skill)
    if not c_job:
        return False
    if c_job in candidate_canon_skills:
        return True
    # Check aliases in candidate set too
    for raw_cand in candidate_canon_skills:
        if canonical_skill(raw_cand) == c_job:
            return True
    # Strict word-boundary check in candidate verified projects/experience text (never invent)
    variants = [c_job]
    for alias, canon in _SKILL_ALIASES.items():
        if canon == c_job:
            variants.append(alias)
    for var in variants:
        if len(var) <= 1:
            continue
        pattern = r"(?<![a-z0-9])" + re.escape(var) + r"(?![a-z0-9])"
        if re.search(pattern, candidate_corpus):
            return True
    return False


def _estimate_experience_years(experience: List[Any]) -> float:
    total_months = 0.0
    for exp in experience:
        start = str(getattr(exp, "start_date", "") or "")
        end = str(getattr(exp, "end_date", "") or "")
        current = bool(getattr(exp, "current", False))
        years_start = re.findall(r"(20\d{2}|19\d{2})", start)
        years_end = re.findall(r"(20\d{2}|19\d{2})", end)
        if years_start:
            y1 = int(years_start[0])
            y2 = 2026 if current or "present" in end.lower() else (int(years_end[0]) if years_end else y1)
            span_yrs = max(0.25, min(15.0, float(y2 - y1) if y2 > y1 else 0.5))
            # Count internships lightly as partial exposure unless multiple
            role_l = str(getattr(exp, "role", "") or "").lower()
            if "intern" in role_l or "trainee" in role_l:
                total_months += min(6.0, span_yrs * 12) * 0.5
            else:
                total_months += span_yrs * 12
        elif getattr(exp, "role", "").strip():
            role_l = str(getattr(exp, "role", "") or "").lower()
            total_months += 3.0 if "intern" in role_l else 12.0
    return round(total_months / 12.0, 1)


async def load_active_user_resume_doc(
    db: AsyncIOMotorDatabase,
    user_id: str,
    resume_id: Optional[str] = None,
) -> Optional[dict]:
    """
    Pick the candidate's approved resume (preferred) or default/latest edited resume.
    """
    if resume_id:
        from bson import ObjectId
        try:
            doc = await db.resumes.find_one({"_id": ObjectId(resume_id), "user_id": user_id})
            if doc:
                return doc
        except Exception:
            pass

    # Prefer Phase 2/3 approved resume + default resume
    resumes = [
        doc
        async for doc in db.resumes.find({"user_id": user_id}).sort(
            [("phase2_approved", -1), ("is_default", -1), ("updated_at", -1)]
        )
    ]
    return resumes[0] if resumes else None


def resume_doc_to_data(resume_doc: Optional[dict]) -> ResumeData:
    if not resume_doc:
        return ResumeData()
    if resume_doc.get("edited_resume"):
        return ResumeData.model_validate(resume_doc["edited_resume"])
    if resume_doc.get("structured_resume_data"):
        return ResumeData.model_validate(resume_doc["structured_resume_data"])
    return legacy_sections_to_resume_data(resume_doc.get("sections") or {})


def extract_resume_intelligence(
    resume_doc: Optional[dict],
    profile: Optional[dict] = None,
    preferences: Optional[CareerPreferencesPayload] = None,
) -> Tuple[ResumeIntelligenceOut, ResumeData, Set[str], str]:
    """
    Build verified Resume Intelligence strictly from approved/edited resume (+ profile fallback
    for skills if resume has none yet). Keeps inferred interests separate from verified qualifications.
    Returns (intelligence_out, resume_data, verified_canon_skills, verified_corpus_text).
    """
    rd = resume_doc_to_data(resume_doc)
    profile = profile or {}
    is_approved = bool(resume_doc.get("phase2_approved")) if resume_doc else False

    # Collect strictly verified skills from resume
    raw_skills: List[str] = list(rd.technical_skills.flattened_unique())
    for proj in rd.projects:
        for tech in proj.tech_stack:
            if tech.strip():
                raw_skills.append(tech.strip())

    # If user explicitly curated skills on profile, include only those when resume skills are sparse
    if not raw_skills and profile.get("skills"):
        raw_skills.extend(str(s).strip() for s in profile.get("skills") or [] if str(s).strip())

    seen_canon: Set[str] = set()
    languages: List[str] = []
    frameworks: List[str] = []
    databases: List[str] = []
    ai_ml: List[str] = []
    cloud: List[str] = []
    tools: List[str] = []
    soft_skills: List[str] = list(dict.fromkeys(s.strip() for s in rd.technical_skills.soft_skills if s.strip()))
    all_verified: List[str] = []

    soft_canon = {s.lower() for s in soft_skills}

    def _add_unique(bucket: List[str], label: str):
        if label not in bucket:
            bucket.append(label)

    for s in raw_skills:
        cleaned = s.strip()
        if not cleaned:
            continue
        c = canonical_skill(cleaned)
        if c not in seen_canon:
            seen_canon.add(c)
            all_verified.append(cleaned)
        if c in soft_canon:
            continue
        if c in _LANGUAGE_SET:
            _add_unique(languages, cleaned)
        elif c in _AI_ML_SET:
            _add_unique(ai_ml, cleaned)
        elif c in _DATABASE_SET:
            _add_unique(databases, cleaned)
        elif c in _CLOUD_SET:
            _add_unique(cloud, cleaned)
        elif c in _FRAMEWORK_SET:
            _add_unique(frameworks, cleaned)
        else:
            # Classify explicitly from ResumeData groups where known
            if cleaned in rd.technical_skills.languages:
                _add_unique(languages, cleaned)
            elif cleaned in rd.technical_skills.frameworks:
                _add_unique(frameworks, cleaned)
            elif cleaned in rd.technical_skills.databases:
                _add_unique(databases, cleaned)
            else:
                _add_unique(tools, cleaned)

    edu_signals: List[ResumeEducationSignal] = []
    for e in rd.education:
        edu_signals.append(
            ResumeEducationSignal(
                institution=e.institution,
                degree=e.degree,
                specialization=e.field_of_study,
                graduation_year=e.end_date or e.start_date,
                gpa=e.gpa,
            )
        )
    if not edu_signals and (profile.get("college") or profile.get("program")):
        edu_signals.append(
            ResumeEducationSignal(
                institution=str(profile.get("college") or ""),
                degree=str(profile.get("program") or ""),
                graduation_year=str(profile.get("graduation_year") or ""),
            )
        )

    exp_signals: List[ResumeExperienceSignal] = []
    internships_count = 0
    for ex in rd.experience:
        is_intern = any(k in (ex.role or "").lower() for k in ("intern", "trainee", "apprentice"))
        if is_intern:
            internships_count += 1
        dur = " - ".join(p for p in [ex.start_date, "Present" if ex.current else ex.end_date] if p)
        exp_signals.append(
            ResumeExperienceSignal(
                company=ex.company,
                role=ex.role,
                is_internship=is_intern,
                duration_text=dur,
                summary=strip_html(ex.description_html)[0][:260],
            )
        )

    proj_signals: List[ResumeProjectSignal] = []
    for pr in rd.projects:
        proj_signals.append(
            ResumeProjectSignal(
                name=pr.name,
                role=pr.role,
                tech_stack=list(pr.tech_stack),
                summary=strip_html(pr.description_html)[0][:260],
            )
        )

    achievements = [a.title for a in rd.achievements if a.title.strip()]
    exp_years = _estimate_experience_years(rd.experience)

    if exp_years >= 5.0:
        candidate_level = "Senior"
    elif exp_years >= 2.0:
        candidate_level = "Mid-level"
    elif exp_years >= 0.5 and len(rd.experience) > internships_count:
        candidate_level = "Entry-level"
    else:
        candidate_level = "Student / Fresher"

    # Override explicitly only if user configured experienced level in preferences
    if preferences and preferences.experience_level.strip():
        pref_lvl = preferences.experience_level.strip()
        if pref_lvl in ("Student / Fresher", "Fresher", "Student"):
            candidate_level = "Student / Fresher"
        elif pref_lvl in ("Entry-level", "Entry-Level"):
            candidate_level = "Entry-level"
        elif pref_lvl in ("Mid-level", "Experienced") and exp_years >= 2.0:
            candidate_level = "Mid-level"

    # Verified technical domains strictly from demonstrated resume skills/projects
    verified_domains: List[str] = []
    if ai_ml:
        verified_domains.append("AI & Machine Learning")
    if any(canonical_skill(f) in {"fastapi", "django", "flask", "node.js", "express", "spring boot"} for f in all_verified):
        verified_domains.append("Backend Engineering")
    if any(canonical_skill(f) in {"react", "next.js", "vue", "angular", "tailwind css"} for f in all_verified):
        verified_domains.append("Frontend / Full-Stack Web")
    if any(canonical_skill(f) in {"pandas", "numpy", "sql", "power bi", "tableau"} for f in all_verified):
        verified_domains.append("Data Science & Analytics")
    if cloud:
        verified_domains.append("Cloud & DevOps")

    inferred_interests: List[str] = []
    if rd.personal_info.headline.strip():
        inferred_interests.append(rd.personal_info.headline.strip())
    if resume_doc and (resume_doc.get("target_role") or "").strip():
        tr = resume_doc["target_role"].strip()
        if tr not in inferred_interests:
            inferred_interests.append(tr)
    if preferences:
        for ci in preferences.career_interests:
            if ci not in inferred_interests:
                inferred_interests.append(ci)

    corpus_parts = [
        rd.personal_info.headline,
        strip_html(rd.summary_html)[0],
        *(strip_html(e.description_html)[0] for e in rd.experience),
        *(f"{p.name} {' '.join(p.tech_stack)} {strip_html(p.description_html)[0]}" for p in rd.projects),
        *(f"{c.title} {strip_html(c.content_html)[0]}" for c in rd.custom_sections),
    ]
    corpus_text = " ".join(corpus_parts).lower()

    notice = (
        f"Intelligence extracted from your {'approved' if is_approved else 'latest'} resume "
        f"({len(all_verified)} verified skills, {len(proj_signals)} projects, {len(exp_signals)} experience entries)."
        if resume_doc
        else "No resume uploaded yet — matching uses your profile fields. Upload and approve a resume for accurate scoring."
    )

    intel = ResumeIntelligenceOut(
        resume_id=str(resume_doc["_id"]) if resume_doc else None,
        resume_title=str(resume_doc.get("title") or "") if resume_doc else "",
        is_approved_resume=is_approved,
        candidate_level=candidate_level,
        estimated_experience_years=exp_years,
        skills=CategorizedResumeSkills(
            languages=languages,
            frameworks_libraries=frameworks,
            databases=databases,
            ai_ml=ai_ml,
            cloud=cloud,
            developer_tools=tools,
            soft_skills=soft_skills,
            all_verified_skills=all_verified,
        ),
        education=edu_signals,
        experience=exp_signals,
        internships_count=internships_count,
        projects=proj_signals,
        achievements=achievements,
        verified_domains=verified_domains,
        inferred_interests=inferred_interests,
        notice=notice,
    )
    return intel, rd, seen_canon, corpus_text


def score_and_explain_job(
    job_doc: dict,
    intel: ResumeIntelligenceOut,
    resume_data: ResumeData,
    candidate_canon_skills: Set[str],
    candidate_corpus: str,
    preferences: CareerPreferencesPayload,
    weights: Optional[Dict[str, int]] = None,
) -> Tuple[Optional[int], List[str], List[str], List[MatchScoreCategoryDetail], MatchExplanationOut]:
    """
    Transparent 5-category job match engine (0-100).
    Returns:
      (match_percentage, matched_skills, missing_skills, score_breakdown, match_explanation)
    """
    w = weights or DEFAULT_MATCH_WEIGHTS
    w_skills = w.get("technical_skills", 35)
    w_edu = w.get("education", 15)
    w_exp_proj = w.get("experience_projects", 20)
    w_pref = w.get("career_preferences", 15)
    w_level = w.get("experience_level", 15)

    req_skills = [str(s).strip() for s in (job_doc.get("skills_required") or []) if str(s).strip()]
    pref_skills = [str(s).strip() for s in (job_doc.get("preferred_skills") or []) if str(s).strip()]
    job_title = str(job_doc.get("title") or "")
    job_desc = str(job_doc.get("description") or "")
    job_loc = str(job_doc.get("location") or "")
    job_type = str(job_doc.get("job_type") or "Full-Time")
    work_mode = str(job_doc.get("work_mode") or "On-site")
    edu_req = str(job_doc.get("education_requirements") or "Not disclosed")
    exp_req = str(job_doc.get("experience_requirements") or "Not disclosed")
    job_exp_level = str(job_doc.get("experience_level") or "Not disclosed")
    fresher_friendly = bool(job_doc.get("fresher_friendly", False)) or job_type.lower() == "internship"

    # If user has neither resume skills nor any resume content, keep honest minimal output
    has_candidate_evidence = bool(
        candidate_canon_skills or intel.projects or intel.experience or intel.education or candidate_corpus.strip()
    )

    why_matches: List[str] = []
    missing_reqs: List[str] = []
    recommendations: List[str] = []

    # ── 1. Technical Skills Match (35 pts) ────────────────────────────────────
    matched_skills: List[str] = []
    missing_skills: List[str] = []
    matched_pref: List[str] = []
    missing_pref: List[str] = []

    for sk in req_skills:
        if _skill_matches_candidate(sk, candidate_canon_skills, candidate_corpus):
            matched_skills.append(sk)
        else:
            missing_skills.append(sk)

    for sk in pref_skills:
        if _skill_matches_candidate(sk, candidate_canon_skills, candidate_corpus):
            matched_pref.append(sk)
        else:
            missing_pref.append(sk)

    if not has_candidate_evidence:
        skills_score = 0
        skills_reason = "No verified resume skills found yet."
    elif req_skills:
        req_ratio = len(matched_skills) / len(req_skills)
        pref_bonus = (len(matched_pref) / len(pref_skills)) * 0.12 if pref_skills else 0.0
        skills_score = min(w_skills, round(min(1.0, req_ratio + pref_bonus) * w_skills))
        skills_reason = f"Matched {len(matched_skills)}/{len(req_skills)} required skills" + (
            f" + {len(matched_pref)}/{len(pref_skills)} preferred." if pref_skills else "."
        )
        if matched_skills:
            why_matches.append(f"Verified skills alignment: {', '.join(matched_skills[:6])}.")
        if missing_skills:
            missing_reqs.append(f"Required skills not found in resume: {', '.join(missing_skills[:6])}.")
        if missing_pref:
            missing_reqs.append(f"Preferred skills not listed: {', '.join(missing_pref[:4])}.")
    else:
        # Job didn't list structured tech tags; evaluate role/domain keywords in description
        jd_words = {t for t in re.findall(r"[a-z]{3,}", f"{job_title} {job_desc}".lower())}
        overlap = [s for s in intel.skills.all_verified_skills if canonical_skill(s) in jd_words]
        ratio = min(1.0, len(overlap) / 4.0) if overlap else 0.35
        skills_score = round(ratio * w_skills)
        skills_reason = "Listing omits structured skill tags; scored from verified domain term overlap."

    # ── 2. Education Match (15 pts) ───────────────────────────────────────────
    edu_text = " ".join(f"{e.degree} {e.specialization} {e.institution}" for e in intel.education).lower()
    has_cs_or_stem = any(
        k in edu_text
        for k in ("bca", "b.tech", "b.e", "b.sc", "computer", "software", "ai", "data", "mca", "m.tech", "engineering", "it")
    )
    has_masters = any(k in edu_text for k in ("mca", "m.tech", "m.sc", "master", "ms ", "mba"))
    has_bachelors = has_cs_or_stem or any(k in edu_text for k in ("bachelor", "b.", "undergraduate"))

    if not intel.education:
        edu_score = round(w_edu * 0.45) if "not disclosed" in edu_req.lower() or "optional" in edu_req.lower() else round(w_edu * 0.2)
        edu_compat = "Education details not found in resume."
        if "not disclosed" not in edu_req.lower():
            missing_reqs.append(f"Add education details to verify eligibility for: {edu_req}.")
    elif "phd" in edu_req.lower():
        edu_score = w_edu if "phd" in edu_text or "doctor" in edu_text else round(w_edu * 0.45)
        edu_compat = "Meets doctorate requirement." if edu_score == w_edu else "Listing mentions PhD; your degree does not indicate PhD."
        if edu_score < w_edu:
            missing_reqs.append("Listing references PhD qualification.")
    elif "master" in edu_req.lower() and "bachelor" not in edu_req.lower():
        if has_masters:
            edu_score = w_edu
            edu_compat = "Master's degree matches listing qualification."
        else:
            edu_score = round(w_edu * 0.6)
            edu_compat = "Listing prefers Master's; Bachelor's candidate may still check equivalent criteria."
            missing_reqs.append("Listing prefers a Master's degree.")
    else:
        if has_cs_or_stem or has_bachelors:
            edu_score = w_edu
            edu_compat = "Your technical/CS degree aligns well with the qualification criteria."
            why_matches.append(f"Education fit: {intel.education[0].degree or 'Technical degree'} aligns with role requirements.")
        else:
            edu_score = round(w_edu * 0.7)
            edu_compat = "Degree verified on resume; verify domain specialization alignment."

    # ── 3. Experience / Project Relevance (20 pts) ────────────────────────────
    job_tokens = {
        t
        for t in re.findall(r"[a-z0-9+#.]{2,}", f"{job_title} {' '.join(req_skills)} {job_desc[:900]}".lower())
        if len(t) >= 3
    }

    relevant_projects: List[str] = []
    relevant_experience: List[str] = []

    for pr in intel.projects:
        pr_tokens = {t for t in re.findall(r"[a-z0-9+#.]{2,}", f"{pr.name} {' '.join(pr.tech_stack)} {pr.summary}".lower())}
        shared = pr_tokens & job_tokens
        if len(shared) >= 2 or any(_skill_matches_candidate(sk, {canonical_skill(t) for t in pr.tech_stack}, pr.summary.lower()) for sk in req_skills):
            if pr.name.strip():
                relevant_projects.append(pr.name.strip())

    for ex in intel.experience:
        ex_tokens = {t for t in re.findall(r"[a-z0-9+#.]{2,}", f"{ex.role} {ex.company} {ex.summary}".lower())}
        if len(ex_tokens & job_tokens) >= 2 or any(w in (ex.role or "").lower() for w in job_title.lower().split() if len(w) > 3):
            label = f"{ex.role} at {ex.company}".strip(" at")
            if label:
                relevant_experience.append(label)

    if not has_candidate_evidence:
        exp_proj_score = 0
        exp_proj_reason = "No projects or experience found on resume yet."
    else:
        proj_pts = min(12, len(relevant_projects) * 5 + (3 if intel.projects else 0))
        exp_pts = min(8, len(relevant_experience) * 5 + (3 if intel.experience else (2 if fresher_friendly and len(relevant_projects) >= 2 else 0)))
        exp_proj_score = min(w_exp_proj, round(((proj_pts + exp_pts) / 20.0) * w_exp_proj))
        exp_proj_reason = (
            f"{len(relevant_projects)} relevant project(s) and {len(relevant_experience)} relevant experience item(s) matched."
        )
        if relevant_projects:
            why_matches.append(f"Relevant projects: {', '.join(relevant_projects[:3])}.")
            recommendations.append(f"Highlight your project '{relevant_projects[0]}' and its measurable outcomes prominently.")
        elif intel.projects:
            recommendations.append("Tailor project bullet points with keywords already present in your work to connect better with this role.")
        if relevant_experience:
            why_matches.append(f"Relevant experience: {', '.join(relevant_experience[:2])}.")

    # ── 4. Career Preference Match (15 pts) ───────────────────────────────────
    pref_pts = 0.0
    pref_notes: List[str] = []

    # Location / work mode match (up to 6 pts)
    pref_locs = [l.lower() for l in preferences.preferred_locations if l.strip()]
    jloc_l = job_loc.lower()
    wmode_l = work_mode.lower()

    if wmode_l == "remote" and ("remote" in pref_locs or "worldwide" in jloc_l or "anywhere" in jloc_l or preferences.preferred_work_mode.lower() in ("remote", "any", "")):
        pref_pts += 6.0
        pref_notes.append("Remote preference compatible")
    elif pref_locs:
        loc_hit = any(
            pl in jloc_l
            or (pl == "india" and any(c in jloc_l for c in ("india", "bengaluru", "bangalore", "mangaluru", "mangalore", "udupi", "karnataka", "hyderabad", "pune", "mumbai", "delhi", "chennai")))
            or (pl in ("bengaluru", "bangalore") and ("bengaluru" in jloc_l or "bangalore" in jloc_l))
            or (pl in ("mangaluru", "mangalore") and ("mangaluru" in jloc_l or "mangalore" in jloc_l))
            or (pl == "karnataka" and any(c in jloc_l for c in ("karnataka", "bengaluru", "bangalore", "mangaluru", "udupi", "mysuru")))
            or (pl == "international opportunities" and "india" not in jloc_l)
            for pl in pref_locs
        )
        if loc_hit:
            pref_pts += 6.0
            pref_notes.append(f"Location fits ({job_loc})")
        elif preferences.willing_to_relocate:
            pref_pts += 4.0
            pref_notes.append("Willing to relocate")
        else:
            pref_pts += 1.5
    else:
        pref_pts += 4.5  # Neutral when location preference isn't set

    # Work mode + employment type fit (up to 4 pts)
    wm_pref = preferences.preferred_work_mode.lower()
    pref_wms = {m.lower() for m in preferences.work_modes}
    pref_ets = {t.lower() for t in preferences.employment_types}
    wm_match = (wm_pref in ("", "any") and not pref_wms) or (wm_pref == wmode_l) or (wmode_l in pref_wms)
    et_match = (not pref_ets) or (job_type.lower() in pref_ets)
    if wm_match and et_match:
        pref_pts += 4.0
    elif wm_match or et_match:
        pref_pts += 2.5

    # Role / career interest match (up to 5 pts)
    interests = [ci.lower() for ci in preferences.career_interests if ci.strip()]
    title_l = job_title.lower()
    if interests:
        interest_hit = any(
            ci in title_l or any(tok in title_l for tok in ci.split() if len(tok) > 2)
            for ci in interests
        )
        if interest_hit:
            pref_pts += 5.0
            pref_notes.append("Matches target role interest")
        else:
            pref_pts += 1.5
    else:
        pref_pts += 3.5

    pref_score = min(w_pref, round((pref_pts / 15.0) * w_pref))
    pref_compat = ", ".join(pref_notes) if pref_notes else "Aligned with general career preferences."
    if pref_pts >= 11:
        why_matches.append(f"Career preference alignment: {pref_compat}.")

    # ── 5. Experience Level Compatibility (15 pts) ────────────────────────────
    cand_lvl = intel.candidate_level.lower()
    j_lvl = job_exp_level.lower()

    if "student" in cand_lvl or "fresher" in cand_lvl:
        if job_type.lower() == "internship" or fresher_friendly or "fresher" in j_lvl or "entry" in j_lvl:
            level_score = w_level
            exp_compat = "Great fit for students / freshers (internship or fresher-friendly criteria)."
            why_matches.append(exp_compat)
        elif "not disclosed" in j_lvl:
            level_score = round(w_level * 0.72)
            exp_compat = "Experience years not disclosed by employer; review job description details."
        elif "mid" in j_lvl:
            level_score = round(w_level * 0.45)
            exp_compat = f"Listing asks for {exp_req}; your projects help, though formal experience is below requirement."
            missing_reqs.append(f"Experience requirement ({exp_req}) exceeds current verified experience ({intel.estimated_experience_years} yrs).")
        else:  # Senior
            level_score = round(w_level * 0.2)
            exp_compat = f"Senior-level role ({exp_req}); likely requires extensive industry experience."
            missing_reqs.append(f"Seniority gap: role requires {exp_req}.")
    elif "entry" in cand_lvl:
        if fresher_friendly or "entry" in j_lvl or "not disclosed" in j_lvl:
            level_score = w_level
            exp_compat = "Compatible with your entry-level experience."
        elif "mid" in j_lvl:
            level_score = round(w_level * 0.65)
            exp_compat = f"Slightly above entry-level ({exp_req}); strong project portfolio recommended."
        else:
            level_score = round(w_level * 0.3)
            exp_compat = f"Senior role ({exp_req}) above current experience."
            missing_reqs.append(f"Role expects senior experience ({exp_req}).")
    else:
        level_score = w_level if "senior" not in j_lvl or intel.estimated_experience_years >= 4.0 else round(w_level * 0.6)
        exp_compat = f"Verified experience (~{intel.estimated_experience_years} yrs) compared against {exp_req}."

    # Recommendations (Strict No-Fabrication: never tell user to falsely list skills they don't have)
    if missing_skills:
        recommendations.append(
            f"Do not add unverified skills to your resume; consider learning or building a mini-project in: {', '.join(missing_skills[:3])}."
        )
    if not any(s for s in (matched_skills + relevant_projects)):
        recommendations.append("Update your resume summary or Career Preferences if targeting this domain.")

    # Compute exact deterministic sum
    total_score = max(0, min(100, skills_score + edu_score + exp_proj_score + pref_score + level_score))

    breakdown = [
        MatchScoreCategoryDetail(
            key="technical_skills",
            label="Technical Skills",
            score=skills_score,
            max_score=w_skills,
            reason=skills_reason,
        ),
        MatchScoreCategoryDetail(
            key="education",
            label="Education",
            score=edu_score,
            max_score=w_edu,
            reason=edu_compat,
        ),
        MatchScoreCategoryDetail(
            key="experience_projects",
            label="Projects & Experience",
            score=exp_proj_score,
            max_score=w_exp_proj,
            reason=exp_proj_reason,
        ),
        MatchScoreCategoryDetail(
            key="career_preferences",
            label="Career Preferences",
            score=pref_score,
            max_score=w_pref,
            reason=pref_compat,
        ),
        MatchScoreCategoryDetail(
            key="experience_level",
            label="Experience Level",
            score=level_score,
            max_score=w_level,
            reason=exp_compat,
        ),
    ]

    explanation = MatchExplanationOut(
        why_matches=why_matches or ["Partial alignment detected from your resume profile."],
        missing_requirements=missing_reqs,
        recommendations=recommendations,
        relevant_projects=relevant_projects,
        relevant_experience=relevant_experience,
        education_compatibility=edu_compat,
        experience_compatibility=exp_compat,
        preference_compatibility=pref_compat,
    )

    return total_score, matched_skills, missing_skills, breakdown, explanation


async def run_ai_deep_job_analysis(
    job_doc: dict,
    intel: ResumeIntelligenceOut,
    resume_data: ResumeData,
) -> AIJobDeepAnalysisResponse:
    """
    On-demand AI semantic comparison for a single selected job.
    Uses existing AI Gateway (Gemini -> Groq -> OpenRouter). Never alters deterministic scores
    and never fabricates candidate skills.
    """
    job_id = str(job_doc.get("_id", ""))
    system_prompt = (
        "You are a truthful AI Career Advisor. Compare the candidate's VERIFIED resume against a REAL job listing.\n"
        "STRICT RULES:\n"
        "1. NEVER assume or claim the candidate possesses any skill not explicitly in their verified skills or projects.\n"
        "2. NEVER advise adding skills they haven't actually practiced or learned.\n"
        "3. Return STRICT JSON ONLY matching keys: semantic_fit_summary (string), "
        "aligned_project_highlights (array of strings), verified_gaps_to_address (array of strings), "
        "application_tips (array of strings)."
    )
    user_payload = {
        "verified_candidate": {
            "level": intel.candidate_level,
            "verified_skills": intel.skills.all_verified_skills[:25],
            "education": [e.model_dump() for e in intel.education[:3]],
            "projects": [p.model_dump() for p in intel.projects[:5]],
            "experience": [ex.model_dump() for ex in intel.experience[:4]],
            "headline": resume_data.personal_info.headline,
        },
        "job_listing": {
            "title": job_doc.get("title", ""),
            "company": job_doc.get("company_name", ""),
            "location": job_doc.get("location", ""),
            "job_type": job_doc.get("job_type", ""),
            "skills_required": job_doc.get("skills_required", []),
            "experience_requirements": job_doc.get("experience_requirements", "Not disclosed"),
            "description_excerpt": str(job_doc.get("description") or "")[:1800],
        },
    }

    try:
        parsed, gw_res = await ai_gateway.generate_json(
            system_prompt=system_prompt,
            user_prompt=f"Analyze compatibility concisely in JSON:\n{user_payload}",
        )
        return AIJobDeepAnalysisResponse(
            job_id=job_id,
            provider_used=f"{gw_res.provider}/{gw_res.model}",
            semantic_fit_summary=str(parsed.get("semantic_fit_summary") or ""),
            aligned_project_highlights=[str(x) for x in (parsed.get("aligned_project_highlights") or []) if x][:5],
            verified_gaps_to_address=[str(x) for x in (parsed.get("verified_gaps_to_address") or []) if x][:5],
            application_tips=[str(x) for x in (parsed.get("application_tips") or []) if x][:5],
        )
    except AIGatewayUnavailableError:
        return AIJobDeepAnalysisResponse(
            job_id=job_id,
            provider_used="deterministic-fallback",
            semantic_fit_summary=(
                f"AI providers are unavailable right now. Based on deterministic verification, your profile "
                f"has {len(intel.skills.all_verified_skills)} verified skills and {len(intel.projects)} projects "
                f"evaluated against {job_doc.get('title', 'this opportunity')}."
            ),
            aligned_project_highlights=[
                f"{p.name}: {', '.join(p.tech_stack[:4])}" for p in intel.projects[:3] if p.name
            ],
            verified_gaps_to_address=[
                "Review any unverified required skills in the deterministic breakdown before applying."
            ],
            application_tips=[
                "Highlight your strongest matching projects and measurable work at the top of your resume."
            ],
        )
