"""
app/services/ats_scorer.py
--------------------------
Real, deterministic Python-based ATS (Applicant Tracking System) Analyzer.
Computes transparent, reproducible scores directly from canonical ResumeData
(and optional target_role / job_description). NEVER fabricates scores.
"""
from __future__ import annotations

import html
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set, Tuple

from app.schemas.resume import (
    ATSAnalysisResponse,
    ATSSuggestion,
    FormattingIssue,
    ResumeData,
)

# Strong action verbs commonly scored favorably by ATS & recruiter heuristics
ACTION_VERBS: Set[str] = {
    "accelerated", "achieved", "architected", "automated", "built", "configured",
    "created", "decreased", "delivered", "deployed", "designed", "developed",
    "diagnosed", "engineered", "enhanced", "established", "evaluated", "executed",
    "expanded", "formulated", "generated", "implemented", "improved", "increased",
    "integrated", "launched", "led", "maintained", "migrated", "modeled",
    "modernized", "monitored", "optimized", "orchestrated", "parsed", "pioneered",
    "processed", "produced", "programmed", "reduced", "refactored", "researched",
    "resolved", "scaled", "shipped", "simplified", "spearheaded", "standardized",
    "streamlined", "tested", "trained", "transformed", "tuned", "validated",
}

WEAK_PHRASES = (
    "responsible for",
    "helped with",
    "worked on",
    "assisted in",
    "duties included",
    "tasked with",
)

# Common English stopwords for JD keyword extraction
_STOPWORDS: Set[str] = {
    "a", "an", "and", "are", "as", "at", "be", "been", "being", "by", "can",
    "could", "do", "does", "for", "from", "had", "has", "have", "he", "her",
    "here", "his", "how", "i", "if", "in", "into", "is", "it", "its", "just",
    "like", "make", "many", "may", "me", "more", "most", "must", "my", "no",
    "not", "of", "on", "or", "other", "our", "out", "over", "own", "same",
    "she", "should", "so", "some", "such", "than", "that", "the", "their",
    "them", "then", "there", "these", "they", "this", "those", "through", "to",
    "too", "under", "up", "use", "using", "very", "was", "we", "were", "what",
    "when", "where", "which", "while", "who", "will", "with", "would", "you",
    "your", "experience", "years", "year", "work", "working", "team", "role",
    "job", "candidate", "skills", "skill", "strong", "good", "knowledge",
    "ability", "preferred", "required", "plus", "minimum", "degree", "bachelor",
    "related", "field", "equivalent", "looking", "seeking", "join", "company",
    "position", "responsibilities", "qualifications", "requirements", "including",
    "etc", "new", "well", "within", "across", "based", "build", "building",
}

# Curated technical taxonomy used ONLY to infer relevant industry terms when
# matching against a target role title or extracting structured tech tokens from a JD.
KNOWN_TECH_KEYWORDS: Set[str] = {
    "python", "java", "javascript", "typescript", "c++", "c#", "go", "rust", "sql",
    "nosql", "react", "next.js", "vue", "angular", "node.js", "express", "fastapi",
    "django", "flask", "spring boot", "pytorch", "tensorflow", "scikit-learn",
    "pandas", "numpy", "nlp", "llm", "rag", "langchain", "openai", "gemini",
    "machine learning", "deep learning", "computer vision", "data structures",
    "algorithms", "rest", "api", "graphql", "docker", "kubernetes", "aws", "azure",
    "gcp", "git", "ci/cd", "github actions", "linux", "mongodb", "postgresql",
    "mysql", "redis", "elasticsearch", "microservices", "system design",
    "unit testing", "pytest", "jest", "tailwind", "html", "css", "power bi",
    "tableau", "excel", "spark", "hadoop", "agile", "scrum", "oop",
}

ROLE_KEYWORD_PROFILES: Dict[str, List[str]] = {
    "ai": ["python", "machine learning", "pytorch", "tensorflow", "nlp", "llm", "rag", "fastapi", "sql", "docker", "git", "rest"],
    "ml": ["python", "machine learning", "pytorch", "tensorflow", "scikit-learn", "pandas", "numpy", "sql", "docker", "git"],
    "data": ["python", "sql", "pandas", "numpy", "tableau", "power bi", "excel", "statistics", "etl", "machine learning"],
    "full-stack": ["javascript", "typescript", "react", "node.js", "python", "fastapi", "sql", "mongodb", "docker", "git", "rest"],
    "fullstack": ["javascript", "typescript", "react", "node.js", "python", "fastapi", "sql", "mongodb", "docker", "git", "rest"],
    "backend": ["python", "java", "node.js", "fastapi", "sql", "postgresql", "mongodb", "redis", "docker", "rest", "microservices", "git"],
    "frontend": ["javascript", "typescript", "react", "html", "css", "tailwind", "next.js", "rest", "git", "jest"],
    "cloud": ["aws", "azure", "gcp", "docker", "kubernetes", "linux", "ci/cd", "python", "git", "microservices"],
    "software": ["python", "java", "javascript", "data structures", "algorithms", "sql", "git", "rest", "oop", "unit testing"],
}


def strip_html(raw_html: str) -> Tuple[str, List[str]]:
    """
    Strip HTML tags from TipTap content, returning clean plain text and individual bullet/line strings.
    """
    if not raw_html:
        return "", []

    # Extract <li> blocks first as separate bullet items
    li_matches = re.findall(r"<li[^>]*>(.*?)</li>", raw_html, flags=re.IGNORECASE | re.DOTALL)
    bullet_lines: List[str] = []
    for m in li_matches:
        txt = html.unescape(re.sub(r"<[^>]+>", " ", m))
        txt = re.sub(r"\s+", " ", txt).strip()
        if txt:
            bullet_lines.append(txt)

    # Also inspect <p> lines if no <li> items existed
    plain = re.sub(r"</(p|li|div|h[1-6]|br)>", "\n", raw_html, flags=re.IGNORECASE)
    plain = html.unescape(re.sub(r"<[^>]+>", " ", plain))
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in plain.split("\n") if ln.strip()]

    if not bullet_lines:
        bullet_lines = [ln.lstrip("-•* ").strip() for ln in lines if len(ln.strip()) > 3]

    return " ".join(lines), bullet_lines


def _extract_target_keywords(target_role: str, job_description: str) -> Tuple[List[str], str]:
    """
    Determine exact target keywords from job_description if provided, else from target_role profile.
    """
    jd = (job_description or "").strip()
    role = (target_role or "").strip()

    if jd:
        jd_lower = jd.lower()
        found: List[str] = []
        # 1. Extract known technical multi-word and single-word terms in JD
        for kw in sorted(KNOWN_TECH_KEYWORDS):
            pattern = r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])"
            if re.search(pattern, jd_lower):
                found.append(kw)

        # 2. Extract prominent domain nouns/tokens if JD is short or non-tech
        tokens = re.findall(r"[a-zA-Z][a-zA-Z0-9+#./-]{1,25}", jd_lower)
        freq: Dict[str, int] = {}
        for tok in tokens:
            tok_clean = tok.strip(".,;:()")
            if len(tok_clean) >= 2 and tok_clean not in _STOPWORDS and not tok_clean.isdigit():
                freq[tok_clean] = freq.get(tok_clean, 0) + 1

        # Add top recurring domain words not already captured
        for tok_clean, _cnt in sorted(freq.items(), key=lambda x: (-x[1], x[0])):
            if tok_clean not in found and len(found) < 24:
                found.append(tok_clean)

        return found[:25], (role or "Custom Job Description")

    if role:
        role_lower = role.lower()
        matched_profile_kws: List[str] = []
        for profile_key, kws in ROLE_KEYWORD_PROFILES.items():
            if profile_key in role_lower:
                for kw in kws:
                    if kw not in matched_profile_kws:
                        matched_profile_kws.append(kw)
        if matched_profile_kws:
            return matched_profile_kws[:18], role

        # Fallback: tokens directly from role string + core engineering readiness keywords
        role_tokens = [
            t.lower()
            for t in re.findall(r"[a-zA-Z0-9+#.-]{2,}", role)
            if t.lower() not in _STOPWORDS
        ]
        return role_tokens, role

    return [], "General ATS Readiness"


def analyze_resume_ats(
    resume_id: str,
    user_id: str,
    resume_data: ResumeData,
    target_role: Optional[str] = None,
    job_description: Optional[str] = None,
    original_text: str = "",
) -> ATSAnalysisResponse:
    """
    Execute genuine multi-factor Python ATS analysis on `resume_data`.
    Returns an ATSAnalysisResponse with transparent scores and actionable diagnostics.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    effective_role = (target_role or resume_data.personal_info.headline or "").strip()

    # Collect all plain text across sections
    summary_text, _ = strip_html(resume_data.summary_html)
    exp_texts: List[str] = []
    exp_bullets: List[str] = []
    for exp in resume_data.experience:
        txt, blts = strip_html(exp.description_html)
        exp_texts.append(f"{exp.role} {exp.company} {txt}")
        exp_bullets.extend(blts)

    proj_texts: List[str] = []
    proj_bullets: List[str] = []
    for proj in resume_data.projects:
        txt, blts = strip_html(proj.description_html)
        proj_texts.append(f"{proj.name} {proj.role} {' '.join(proj.tech_stack)} {txt}")
        proj_bullets.extend(blts)

    edu_texts: List[str] = []
    for edu in resume_data.education:
        txt, _ = strip_html(edu.description_html)
        edu_texts.append(f"{edu.institution} {edu.degree} {edu.field_of_study} {edu.gpa} {txt}")

    ach_texts: List[str] = []
    ach_bullets: List[str] = []
    for ach in resume_data.achievements:
        txt, blts = strip_html(ach.description_html)
        ach_texts.append(f"{ach.title} {ach.issuer} {txt}")
        ach_bullets.extend(blts)

    cert_texts = [f"{c.name} {c.issuer}" for c in resume_data.certifications]
    custom_texts = [f"{cs.title} {strip_html(cs.content_html)[0]}" for cs in resume_data.custom_sections]

    skills_list = resume_data.technical_skills.flattened_unique()
    skills_lower = [s.lower() for s in skills_list]

    narrative_corpus = " ".join([
        resume_data.personal_info.headline,
        summary_text,
        " ".join(exp_texts),
        " ".join(proj_texts),
        " ".join(edu_texts),
        " ".join(ach_texts),
        " ".join(cert_texts),
        " ".join(custom_texts),
    ]).lower()

    full_corpus = (narrative_corpus + " " + " ".join(skills_lower)).strip()
    words = re.findall(r"\b\w+\b", full_corpus)
    word_count = len(words)

    all_bullets = exp_bullets + proj_bullets + ach_bullets

    strengths: List[str] = []
    suggestions: List[ATSSuggestion] = []
    formatting_issues: List[FormattingIssue] = []

    # ── 1. Completeness & Contactability (0–20 pts) ───────────────────────────
    completeness = 0
    pi = resume_data.personal_info
    if pi.full_name.strip():
        completeness += 3
    else:
        suggestions.append(ATSSuggestion(
            section="personal_info",
            priority="high",
            issue="Missing candidate full name.",
            action="Add your full name in the Personal Info header.",
        ))

    if re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", pi.email.strip()):
        completeness += 3
    else:
        suggestions.append(ATSSuggestion(
            section="personal_info",
            priority="high",
            issue="Missing or invalid email address.",
            action="Add a professional email address so recruiters and ATS parsers can index your contact info.",
        ))

    if len(re.sub(r"\D", "", pi.phone or "")) >= 7:
        completeness += 2
    else:
        suggestions.append(ATSSuggestion(
            section="personal_info",
            priority="medium",
            issue="Phone number missing or incomplete.",
            action="Include a reachable phone number in your header.",
        ))

    if pi.linkedin.strip() or pi.github.strip() or pi.portfolio.strip():
        completeness += 2
        strengths.append("Includes professional profile links (GitHub/LinkedIn/Portfolio).")
    else:
        suggestions.append(ATSSuggestion(
            section="personal_info",
            priority="low",
            issue="No LinkedIn, GitHub, or Portfolio URLs found.",
            action="Add GitHub or LinkedIn links to boost technical recruiter verification.",
        ))

    if len(summary_text.split()) >= 15:
        completeness += 2
        strengths.append("Clear career summary/objective provided.")
    else:
        suggestions.append(ATSSuggestion(
            section="summary",
            priority="medium",
            issue="Professional summary is missing or too brief (<15 words).",
            action="Write a focused 2-3 sentence summary highlighting your degree/role and core stack.",
        ))

    if len(resume_data.education) > 0:
        completeness += 3
    else:
        suggestions.append(ATSSuggestion(
            section="education",
            priority="high",
            issue="No education entries present.",
            action="Add your degree, institution, and graduation timeline.",
        ))

    if len(skills_list) >= 3:
        completeness += 2
    else:
        suggestions.append(ATSSuggestion(
            section="technical_skills",
            priority="high",
            issue="Fewer than 3 skills listed in Technical Skills.",
            action="Add concrete programming languages, frameworks, and tools.",
        ))

    if len(resume_data.experience) > 0 or len(resume_data.projects) > 0:
        completeness += 3
        strengths.append("Contains hands-on experience and/or project execution evidence.")
    else:
        suggestions.append(ATSSuggestion(
            section="experience",
            priority="high",
            issue="Neither work experience nor projects are listed.",
            action="Add internships, work experience, or technical projects with measurable deliverables.",
        ))

    # ── 2. Keyword & Role Alignment (0–30 pts) ────────────────────────────────
    target_keywords, role_label = _extract_target_keywords(effective_role, job_description or "")
    matched_keywords: List[str] = []
    missing_keywords: List[str] = []

    if target_keywords:
        for kw in target_keywords:
            pattern = r"(?<![a-z0-9])" + re.escape(kw.lower()) + r"(?![a-z0-9])"
            if re.search(pattern, full_corpus):
                matched_keywords.append(kw)
            else:
                missing_keywords.append(kw)

        ratio = len(matched_keywords) / len(target_keywords)
        keyword_score = round(ratio * 30)
        if ratio >= 0.7:
            strengths.append(f"Strong keyword alignment ({len(matched_keywords)}/{len(target_keywords)}) for {role_label}.")
        elif missing_keywords:
            suggestions.append(ATSSuggestion(
                section="technical_skills",
                priority="high" if ratio < 0.4 else "medium",
                issue=f"Missing {len(missing_keywords)} relevant keywords for {role_label}: {', '.join(missing_keywords[:5])}.",
                action="Only add missing keywords if you genuinely possess those skills, and weave them into project/experience bullets.",
            ))
    else:
        # No JD or recognized role keyword profile provided: score based on recognizable technical vocabulary breadth
        found_tech = []
        for kw in sorted(KNOWN_TECH_KEYWORDS):
            pattern = r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])"
            if re.search(pattern, full_corpus):
                found_tech.append(kw)
        matched_keywords = found_tech[:25]
        # Up to 30 pts proportional to recognizable domain terms (12+ terms = full 30 pts)
        keyword_score = min(30, round((len(matched_keywords) / 12) * 30)) if word_count > 20 else 0
        if len(matched_keywords) < 5 and word_count > 0:
            suggestions.append(ATSSuggestion(
                section="summary",
                priority="medium",
                issue="Specify a Target Role or paste a Job Description for tailored keyword scoring.",
                action="Enter your target job description in ATS Diagnostics to measure exact keyword overlap.",
            ))

    # ── 3. Skills Depth & Contextual Proof (0–20 pts) ─────────────────────────
    verified_in_context: List[str] = []
    listed_only: List[str] = []

    context_text = " ".join(exp_texts + proj_texts + ach_texts).lower()
    for sk in skills_list:
        pattern = r"(?<![a-z0-9])" + re.escape(sk.lower()) + r"(?![a-z0-9])"
        if re.search(pattern, context_text):
            verified_in_context.append(sk)
        else:
            listed_only.append(sk)

    if len(skills_list) == 0:
        skills_depth = 0
    else:
        breadth_pts = min(10, round((len(skills_list) / 10) * 10))
        context_ratio = len(verified_in_context) / len(skills_list)
        context_pts = round(context_ratio * 10)
        skills_depth = min(20, breadth_pts + context_pts)

        if len(verified_in_context) >= 4:
            strengths.append(
                f"{len(verified_in_context)} skills are backed by real evidence inside Experience/Projects."
            )
        if listed_only:
            suggestions.append(ATSSuggestion(
                section="projects",
                priority="medium",
                issue=f"{len(listed_only)} listed skills never appear in Experience or Projects ({', '.join(listed_only[:4])}).",
                action="Mention how you applied these tools in specific project or work bullet points.",
            ))

    # ── 4. Impact Metrics & Action Verbs (0–15 pts) ───────────────────────────
    quantified_bullets = 0
    action_verb_bullets = 0
    weak_phrase_hits = 0

    metric_regex = re.compile(r"(\d+(?:\.\d+)?%|\$\s?\d+|₹\s?\d+|\b\d+(?:\.\d+)?\s*(?:x|ms|s|sec|mins?|hrs?|users|students|requests|api|k|m|lpa)\b|\b\d{2,}\b)", re.I)

    for b in all_bullets:
        b_lower = b.lower().strip()
        first_word = re.sub(r"[^a-z]", "", b_lower.split()[0]) if b_lower.split() else ""
        if first_word in ACTION_VERBS:
            action_verb_bullets += 1
        if metric_regex.search(b):
            quantified_bullets += 1
        if any(wp in b_lower for wp in WEAK_PHRASES):
            weak_phrase_hits += 1

    if len(all_bullets) == 0:
        impact_score = 0
        if len(resume_data.experience) > 0 or len(resume_data.projects) > 0:
            suggestions.append(ATSSuggestion(
                section="experience",
                priority="high",
                issue="Experience/Projects lack structured bullet points.",
                action="Convert paragraph descriptions into concise bullet points starting with strong action verbs.",
            ))
    else:
        verb_ratio = action_verb_bullets / len(all_bullets)
        quant_ratio = quantified_bullets / len(all_bullets)
        impact_score = min(15, round(verb_ratio * 8 + min(1.0, quant_ratio * 2) * 7))
        if weak_phrase_hits > 0:
            impact_score = max(0, impact_score - min(3, weak_phrase_hits))
            suggestions.append(ATSSuggestion(
                section="experience",
                priority="medium",
                issue=f"Found {weak_phrase_hits} passive phrase(s) like 'responsible for' or 'worked on'.",
                action="Replace passive phrasing with ownership verbs (e.g., Engineered, Automated, Built, Reduced).",
            ))
        if quantified_bullets == 0:
            suggestions.append(ATSSuggestion(
                section="projects",
                priority="high",
                issue="Zero measurable metrics found in bullet points.",
                action="Add real outcomes where applicable (e.g., latency reduced, accuracy %, users served, test coverage).",
            ))
        else:
            strengths.append(f"{quantified_bullets} bullet point(s) demonstrate concrete quantified impact.")

    # ── 5. Formatting & ATS Parseability (0–15 pts) ───────────────────────────
    formatting_score = 15

    if word_count == 0:
        formatting_score = 0
        formatting_issues.append(FormattingIssue(
            severity="high",
            issue="Resume contains almost no readable content.",
            recommendation="Populate your resume sections before running ATS screening.",
        ))
    else:
        if word_count < 120:
            formatting_score -= 5
            formatting_issues.append(FormattingIssue(
                severity="high",
                issue=f"Low content density ({word_count} words).",
                recommendation="Aim for 300–750 words for student/early-career ATS resumes.",
            ))
        elif word_count > 1100:
            formatting_score -= 3
            formatting_issues.append(FormattingIssue(
                severity="medium",
                issue=f"Resume is very dense ({word_count} words) and may exceed 2 pages.",
                recommendation="Trim older or repetitive bullets to stay crisp and scannable.",
            ))
        else:
            strengths.append(f"Healthy ATS content length ({word_count} words).")

        # Long walls of text inside individual bullets
        long_bullets = [b for b in all_bullets if len(b.split()) > 45]
        if long_bullets:
            formatting_score -= 3
            formatting_issues.append(FormattingIssue(
                severity="medium",
                issue=f"{len(long_bullets)} bullet point(s) exceed 45 words.",
                recommendation="Keep individual bullets to 1-2 lines (15-30 words) for recruiter scan speed.",
            ))

        # Check for missing dates on experience/education
        missing_dates = any(
            not (e.start_date.strip() or e.end_date.strip())
            for e in resume_data.experience
        ) or any(
            not (ed.start_date.strip() or ed.end_date.strip())
            for ed in resume_data.education
        )
        if missing_dates:
            formatting_score -= 2
            formatting_issues.append(FormattingIssue(
                severity="low",
                issue="One or more Experience or Education entries are missing dates.",
                recommendation="Include start/end dates or expected graduation year for timeline parsing.",
            ))

        # Check raw original text anomalies if uploaded
        if original_text and "|" in original_text and original_text.count("|") > 10:
            formatting_score -= 2
            formatting_issues.append(FormattingIssue(
                severity="medium",
                issue="Source document used multi-column tables.",
                recommendation="Export using Bimba AI's single-column ATS templates for clean parser ordering.",
            ))

    formatting_score = max(0, min(15, formatting_score))
    overall_score = max(0, min(100, completeness + keyword_score + skills_depth + impact_score + formatting_score))

    return ATSAnalysisResponse(
        resume_id=resume_id,
        user_id=user_id,
        overall_score=overall_score,
        breakdown={
            "completeness": completeness,
            "keyword_match": keyword_score,
            "skills_depth": skills_depth,
            "impact_metrics": impact_score,
            "formatting": formatting_score,
        },
        matched_keywords=matched_keywords,
        missing_keywords=missing_keywords,
        skills_analysis={
            "verified_in_context": verified_in_context,
            "listed_only": listed_only,
        },
        formatting_issues=formatting_issues,
        strengths=strengths,
        improvement_suggestions=suggestions,
        target_role_used=role_label,
        metrics={
            "word_count": word_count,
            "bullet_count": len(all_bullets),
            "action_verb_bullets": action_verb_bullets,
            "quantified_bullets": quantified_bullets,
            "total_skills": len(skills_list),
        },
        created_at=now_iso,
    )
