"""
app/services/ats_scorer.py
--------------------------
Phase 4: Transparent, Deterministic Python ATS (Applicant Tracking System) Analyzer.

6 Weighted Scoring Categories (Total = 100):
  1. Resume Structure                  (20 pts)
  2. Relevant Skills                   (20 pts)
  3. Keyword Coverage                  (20 pts)
  4. Content Quality                   (15 pts)
  5. Experience / Project Presentation (15 pts) — Fair student/fresher evaluation
  6. Formatting Compatibility          (10 pts)

Reproducible, explainable criteria with explicit reasons for every lost point.
"""
from __future__ import annotations

import html
import re
from collections import Counter
from datetime import datetime, timezone
from typing import Dict, List, Optional, Set, Tuple

from app.schemas.resume import (
    ATSAnalysisResponse,
    ATSCategoryDetail,
    ATSSuggestion,
    FormattingIssue,
    ResumeData,
)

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
    "in charge of",
)

UNSUPPORTED_SUPERLATIVES = (
    "world class",
    "best ever",
    "guaranteed 100%",
    "ninja",
    "rockstar",
    "guru",
)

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
    """Strip HTML tags from TipTap content, returning clean plain text and individual bullet lines."""
    if not raw_html:
        return "", []

    li_matches = re.findall(r"<li[^>]*>(.*?)</li>", raw_html, flags=re.IGNORECASE | re.DOTALL)
    bullet_lines: List[str] = []
    for m in li_matches:
        txt = html.unescape(re.sub(r"<[^>]+>", " ", m))
        txt = re.sub(r"\s+", " ", txt).strip()
        if txt:
            bullet_lines.append(txt)

    plain = re.sub(r"</(p|li|div|h[1-6]|br)>", "\n", raw_html, flags=re.IGNORECASE)
    plain = html.unescape(re.sub(r"<[^>]+>", " ", plain))
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in plain.split("\n") if ln.strip()]

    if not bullet_lines:
        bullet_lines = [ln.lstrip("-•* ").strip() for ln in lines if len(ln.strip()) > 3]

    return " ".join(lines), bullet_lines


def _extract_target_keywords(target_role: str, job_description: str) -> Tuple[List[str], str]:
    jd = (job_description or "").strip()
    role = (target_role or "").strip()

    if jd:
        jd_lower = jd.lower()
        found: List[str] = []
        for kw in sorted(KNOWN_TECH_KEYWORDS):
            pattern = r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])"
            if re.search(pattern, jd_lower):
                found.append(kw)

        tokens = re.findall(r"[a-zA-Z][a-zA-Z0-9+#./-]{1,25}", jd_lower)
        freq: Dict[str, int] = {}
        for tok in tokens:
            tok_clean = tok.strip(".,;:()")
            if len(tok_clean) >= 2 and tok_clean not in _STOPWORDS and not tok_clean.isdigit():
                freq[tok_clean] = freq.get(tok_clean, 0) + 1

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

        role_tokens = [
            t.lower()
            for t in re.findall(r"[a-zA-Z0-9+#.-]{2,}", role)
            if t.lower() not in _STOPWORDS
        ]
        return role_tokens, role

    return [], "General ATS Readiness"


def _detect_repeated_phrases(bullets: List[str]) -> List[str]:
    """Detect repeated 3-word phrases across bullet points or starting verbs."""
    if len(bullets) < 3:
        return []
    trigrams: Counter[str] = Counter()
    for b in bullets:
        words = [w for w in re.findall(r"[a-z]+", b.lower()) if w not in _STOPWORDS]
        for i in range(len(words) - 2):
            tri = " ".join(words[i : i + 3])
            trigrams[tri] += 1
    return [phrase for phrase, count in trigrams.items() if count >= 3][:5]


def analyze_resume_ats(
    resume_id: str,
    user_id: str,
    resume_data: ResumeData,
    target_role: Optional[str] = None,
    job_description: Optional[str] = None,
    original_text: str = "",
) -> ATSAnalysisResponse:
    """
    Phase 4 Deterministic 6-Category ATS Analysis (Total = 100 pts):
      1. Resume Structure                  (20)
      2. Relevant Skills                   (20)
      3. Keyword Coverage                  (20)
      4. Content Quality                   (15)
      5. Experience / Project Presentation (15)
      6. Formatting Compatibility          (10)
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    effective_role = (target_role or resume_data.personal_info.headline or "").strip()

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

    # Detect Student/Fresher profile fairly (has projects/education but no full-time experience, or has internship)
    has_non_intern_exp = any(
        "intern" not in (e.role or "").lower() for e in resume_data.experience
    )
    fresher_evaluated = (not has_non_intern_exp) and (
        len(resume_data.projects) > 0 or len(resume_data.education) > 0 or len(resume_data.experience) > 0
    )

    strengths: List[str] = []
    suggestions: List[ATSSuggestion] = []
    formatting_issues: List[FormattingIssue] = []

    # ── 1. RESUME STRUCTURE (0–20 pts) ────────────────────────────────────────
    structure_score = 0
    structure_lost: List[str] = []
    structure_tips: List[str] = []
    pi = resume_data.personal_info

    if pi.full_name.strip():
        structure_score += 3
    else:
        structure_lost.append("Missing full name (-3 pts).")
        structure_tips.append("Add your full name in the Personal Information header.")
        suggestions.append(ATSSuggestion(
            section="personal_info", priority="high",
            issue="Missing candidate full name.",
            action="Add your full name in Personal Information.",
        ))

    if re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", pi.email.strip()):
        structure_score += 3
    else:
        structure_lost.append("Missing or invalid email address (-3 pts).")
        structure_tips.append("Include a valid contact email address.")
        suggestions.append(ATSSuggestion(
            section="personal_info", priority="high",
            issue="Missing or invalid email address.",
            action="Add a professional email address so ATS systems can index your contact details.",
        ))

    if len(re.sub(r"\D", "", pi.phone or "")) >= 7:
        structure_score += 2
    else:
        structure_lost.append("Phone number missing or incomplete (-2 pts).")
        structure_tips.append("Add a valid reachable phone number.")

    if pi.linkedin.strip() or pi.github.strip() or pi.portfolio.strip():
        structure_score += 2
        strengths.append("Includes verifiable professional links (LinkedIn/GitHub/Portfolio).")
    else:
        structure_lost.append("No LinkedIn, GitHub, or Portfolio links (-2 pts).")
        structure_tips.append("Include GitHub or LinkedIn URLs for technical verification.")

    if len(summary_text.split()) >= 12:
        structure_score += 2
        strengths.append("Clear career summary/objective section present.")
    else:
        structure_lost.append("Professional summary is missing or under 12 words (-2 pts).")
        structure_tips.append("Add a 2–3 sentence summary grounded in your verified projects/skills.")
        suggestions.append(ATSSuggestion(
            section="summary", priority="medium",
            issue="Summary/Career Objective is missing or too brief.",
            action="Use the AI 'Improve Summary' tool to craft a concise summary from your verified details.",
        ))

    if len(resume_data.education) > 0:
        structure_score += 3
    else:
        structure_lost.append("Education section empty (-3 pts).")
        structure_tips.append("Add your degree, college/university, and graduation timeline.")
        suggestions.append(ATSSuggestion(
            section="education", priority="high",
            issue="No education entries present.",
            action="Add at least one education record with institution and degree.",
        ))

    if len(skills_list) >= 3:
        structure_score += 2
    else:
        structure_lost.append("Fewer than 3 skills listed (-2 pts).")
        structure_tips.append("Populate Technical Skills with languages, frameworks, and tools.")
        suggestions.append(ATSSuggestion(
            section="technical_skills", priority="high",
            issue="Skills section contains fewer than 3 skills.",
            action="List concrete languages, frameworks, databases, and tools you have applied.",
        ))

    if len(resume_data.experience) > 0 or len(resume_data.projects) > 0:
        structure_score += 3
    else:
        structure_lost.append("No projects, internships, or experience entries (-3 pts).")
        structure_tips.append("Add hands-on academic/personal projects, internships, or work experience.")
        suggestions.append(ATSSuggestion(
            section="projects", priority="high",
            issue="Neither work experience nor projects are listed.",
            action="Add real academic/personal projects or internships demonstrating practical skills.",
        ))

    # ── 2. RELEVANT SKILLS (0–20 pts) ─────────────────────────────────────────
    verified_in_context: List[str] = []
    listed_only: List[str] = []
    skills_lost: List[str] = []
    skills_tips: List[str] = []

    context_text = " ".join(exp_texts + proj_texts + ach_texts + custom_texts).lower()
    for sk in skills_list:
        pattern = r"(?<![a-z0-9])" + re.escape(sk.lower()) + r"(?![a-z0-9])"
        if re.search(pattern, context_text):
            verified_in_context.append(sk)
        else:
            listed_only.append(sk)

    if len(skills_list) == 0:
        skills_score = 0
        skills_lost.append("No skills listed (-20 pts).")
        skills_tips.append("Add verified technical and soft skills from your projects and coursework.")
    else:
        breadth_pts = min(10, round((len(skills_list) / 10) * 10))
        context_ratio = len(verified_in_context) / len(skills_list)
        context_pts = round(context_ratio * 10)
        skills_score = min(20, breadth_pts + context_pts)

        if breadth_pts < 10:
            skills_lost.append(f"Skills breadth covers {len(skills_list)}/10 benchmarked skills (-{10 - breadth_pts} pts).")
            skills_tips.append("Include additional genuine frameworks, databases, or tools you have used.")
        if context_pts < 10:
            skills_lost.append(f"{len(listed_only)} listed skill(s) lack narrative proof in Projects/Experience (-{10 - context_pts} pts).")
            skills_tips.append(f"Demonstrate {', '.join(listed_only[:4])} inside real project or experience descriptions.")
        if len(verified_in_context) >= 4:
            strengths.append(f"{len(verified_in_context)} skills are verified in Experience/Project context.")
        if listed_only:
            suggestions.append(ATSSuggestion(
                section="projects", priority="medium",
                issue=f"{len(listed_only)} listed skill(s) never appear in Project or Experience narratives ({', '.join(listed_only[:4])}).",
                action="Reference how you applied these tools in your actual project or internship bullets.",
            ))

    # ── 3. KEYWORD COVERAGE (0–20 pts) ────────────────────────────────────────
    target_keywords, role_label = _extract_target_keywords(effective_role, job_description or "")
    matched_keywords: List[str] = []
    missing_keywords: List[str] = []
    keyword_lost: List[str] = []
    keyword_tips: List[str] = []

    if target_keywords:
        for kw in target_keywords:
            pattern = r"(?<![a-z0-9])" + re.escape(kw.lower()) + r"(?![a-z0-9])"
            if re.search(pattern, full_corpus):
                matched_keywords.append(kw)
            else:
                missing_keywords.append(kw)
        ratio = len(matched_keywords) / len(target_keywords)
        keyword_score = round(ratio * 20)
        if ratio >= 0.7:
            strengths.append(f"Strong keyword alignment ({len(matched_keywords)}/{len(target_keywords)}) for {role_label}.")
        if missing_keywords:
            keyword_lost.append(f"Missing {len(missing_keywords)} target keyword(s) for {role_label}: {', '.join(missing_keywords[:5])} (-{20 - keyword_score} pts).")
            keyword_tips.append("Only add missing keywords if you genuinely have experience with them.")
            suggestions.append(ATSSuggestion(
                section="technical_skills", priority="high" if ratio < 0.4 else "medium",
                issue=f"Missing {len(missing_keywords)} relevant keywords for {role_label}: {', '.join(missing_keywords[:5])}.",
                action="Only include keywords you genuinely possess and incorporate them accurately into project descriptions.",
            ))
    else:
        found_tech = []
        for kw in sorted(KNOWN_TECH_KEYWORDS):
            pattern = r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])"
            if re.search(pattern, full_corpus):
                found_tech.append(kw)
        matched_keywords = found_tech[:25]
        keyword_score = min(20, round((len(matched_keywords) / 10) * 20)) if word_count > 20 else 0
        if keyword_score < 20:
            keyword_lost.append(f"Recognized {len(matched_keywords)} industry keywords without a Target Role (-{20 - keyword_score} pts).")
            keyword_tips.append("Set a Target Role or paste a Job Description for tailored keyword analysis.")

    # ── 4. CONTENT QUALITY (0–15 pts) ─────────────────────────────────────────
    content_quality_score = 0
    quality_lost: List[str] = []
    quality_tips: List[str] = []

    action_verb_bullets = 0
    weak_verbs_found: List[str] = []
    repeated_phrases = _detect_repeated_phrases(all_bullets)
    placeholder_claims = len(re.findall(r"\[X%?\]|\bTBD\b|\bTODO\b", full_corpus, re.I))

    for b in all_bullets:
        b_lower = b.lower().strip()
        first_word = re.sub(r"[^a-z]", "", b_lower.split()[0]) if b_lower.split() else ""
        if first_word in ACTION_VERBS:
            action_verb_bullets += 1
        for wp in WEAK_PHRASES:
            if wp in b_lower and wp not in weak_verbs_found:
                weak_verbs_found.append(wp)

    superlative_hits = [s for s in UNSUPPORTED_SUPERLATIVES if s in full_corpus]

    if word_count < 25:
        content_quality_score = 0
        quality_lost.append("Insufficient narrative text to evaluate clarity (-15 pts).")
        quality_tips.append("Populate descriptions across summary, education, and projects/experience.")
    else:
        if len(all_bullets) > 0:
            verb_ratio = action_verb_bullets / len(all_bullets)
            clarity_pts = 5 if len([b for b in all_bullets if 6 <= len(b.split()) <= 42]) / len(all_bullets) >= 0.7 else 3
            verb_pts = min(6, round(verb_ratio * 6))
            grammar_hygiene_pts = 4
            content_quality_score = verb_pts + clarity_pts + grammar_hygiene_pts
            if verb_pts < 6:
                quality_lost.append(f"{len(all_bullets) - action_verb_bullets} bullet(s) do not start with a strong action verb (-{6 - verb_pts} pts).")
                quality_tips.append("Use AI 'Action Verb Suggestions' to strengthen bullet openings.")
        else:
            # Prose-only resume without bullets yet
            content_quality_score = 6
            quality_lost.append("Descriptions lack concise bullet-point structure (-9 pts).")
            quality_tips.append("Convert long paragraphs into concise scannable bullet points.")

        if weak_verbs_found:
            penalty = min(3, len(weak_verbs_found) + 1)
            content_quality_score = max(0, content_quality_score - penalty)
            quality_lost.append(f"Passive phrasing found: {', '.join(weak_verbs_found[:3])} (-{penalty} pts).")
            quality_tips.append("Replace 'worked on' / 'responsible for' with ownership verbs via AI Assistant.")
            suggestions.append(ATSSuggestion(
                section="experience", priority="medium",
                issue=f"Found passive phrases ({', '.join(weak_verbs_found[:3])}).",
                action="Use AI 'Improve Bullet Points' or 'Make Professional' to strengthen clarity.",
            ))

        if repeated_phrases:
            content_quality_score = max(0, content_quality_score - 2)
            quality_lost.append(f"Repeated phrasing detected ({', '.join(repeated_phrases[:2])}) (-2 pts).")
            quality_tips.append("Vary phrasing across items while keeping facts accurate.")

        if placeholder_claims > 0 or superlative_hits:
            content_quality_score = max(0, content_quality_score - 2)
            quality_lost.append("Contains unresolved placeholders or unsupported claims (-2 pts).")
            quality_tips.append("Replace placeholders like [X%] with verified metrics or remove them.")

    # ── 5. EXPERIENCE / PROJECT PRESENTATION (0–15 pts, fresher-fair) ────────
    quantified_bullets = 0
    metric_regex = re.compile(
        r"(\d+(?:\.\d+)?%|\$\s?\d+|₹\s?\d+|\b\d+(?:\.\d+)?\s*(?:x|ms|s|sec|mins?|hrs?|users|students|requests|api|k|m|lpa)\b|\b\d{2,}\b)",
        re.I,
    )
    for b in all_bullets:
        if metric_regex.search(b):
            quantified_bullets += 1

    exp_proj_score = 0
    exp_proj_lost: List[str] = []
    exp_proj_tips: List[str] = []

    practical_entries = len(resume_data.experience) + len(resume_data.projects)
    if practical_entries == 0:
        exp_proj_score = 0
        exp_proj_lost.append("No projects, internships, or experience entries listed (-15 pts).")
        exp_proj_tips.append("Add academic/personal projects or internships describing technologies and outcomes.")
    else:
        # Fair presentation scoring: practical evidence (6) + structured bullets/tech detail (5) + verified metrics/outcomes (4)
        evidence_pts = min(6, practical_entries * 3)
        tech_rich_count = sum(1 for p in resume_data.projects if len(p.tech_stack) >= 2) + (len(resume_data.experience) if len(skills_list) >= 3 else 0)
        detail_pts = 5 if (len(all_bullets) >= 2 and tech_rich_count >= 1) else (3 if len(all_bullets) >= 1 else 1)
        metric_pts = min(4, quantified_bullets * 2)
        exp_proj_score = min(15, evidence_pts + detail_pts + metric_pts)

        if evidence_pts < 6:
            exp_proj_lost.append("Adding 2+ detailed Projects/Internships/Experience items raises presentation depth.")
        if detail_pts < 5:
            exp_proj_lost.append(f"Limited bullet & technology stack detail (-{5 - detail_pts} pts).")
            exp_proj_tips.append("List technologies used and structured bullet contributions on each Project/Experience.")
        if metric_pts < 4:
            exp_proj_lost.append(f"Limited measurable outcomes where applicable (-{4 - metric_pts} pts).")
            exp_proj_tips.append("Add real metrics (users served, latency, dataset size, accuracy) only where verified.")
            if quantified_bullets == 0:
                suggestions.append(ATSSuggestion(
                    section="projects", priority="high",
                    issue="No measurable outcomes found in project or experience bullets.",
                    action="Include real verified metrics (e.g., requests/day, response time, dataset size) if applicable.",
                ))
        if quantified_bullets > 0:
            strengths.append(f"{quantified_bullets} bullet(s) provide concrete measurable outcomes.")
        if fresher_evaluated:
            strengths.append("Evaluated fairly using student/fresher criteria (projects, internships, education, and skills).")

    # ── 6. FORMATTING COMPATIBILITY (0–10 pts) ────────────────────────────────
    fmt_score = 10
    fmt_lost: List[str] = []
    fmt_tips: List[str] = []

    if word_count == 0:
        fmt_score = 0
        fmt_lost.append("Document contains no readable text (-10 pts).")
        formatting_issues.append(FormattingIssue(
            severity="high", issue="Resume contains no readable content.",
            recommendation="Add structured resume content before running ATS checks.",
        ))
    else:
        if word_count < 110:
            fmt_score -= 3
            fmt_lost.append(f"Low content density ({word_count} words) (-3 pts).")
            formatting_issues.append(FormattingIssue(
                severity="high", issue=f"Low content density ({word_count} words).",
                recommendation="Aim for clear multi-bullet coverage (250–800+ words depending on career stage).",
            ))
        elif word_count > 2200:
            fmt_score -= 1
            fmt_lost.append(f"Very dense multi-page volume ({word_count} words) (-1 pt).")
            formatting_issues.append(FormattingIssue(
                severity="low", issue=f"Dense multi-page content ({word_count} words).",
                recommendation="Ensure key skills and highlights remain clear on Page 1.",
            ))
        else:
            strengths.append(f"Readable ATS word density ({word_count} words).")

        long_bullets = [b for b in all_bullets if len(b.split()) > 55]
        if long_bullets:
            fmt_score -= 2
            fmt_lost.append(f"{len(long_bullets)} bullet(s) exceed 55 words (-2 pts).")
            formatting_issues.append(FormattingIssue(
                severity="medium", issue=f"{len(long_bullets)} overly long bullet point(s).",
                recommendation="Split long walls of text into crisp 1–2 line bullet points.",
            ))

        missing_dates = any(
            not (e.start_date.strip() or e.end_date.strip()) for e in resume_data.experience
        ) or any(
            not (ed.start_date.strip() or ed.end_date.strip()) for ed in resume_data.education
        )
        if missing_dates:
            fmt_score -= 2
            fmt_lost.append("Missing dates on Experience or Education entries (-2 pts).")
            formatting_issues.append(FormattingIssue(
                severity="low", issue="Some Education or Experience items are missing dates.",
                recommendation="Add start/end dates or graduation year for chronological ATS parsing.",
            ))

        if original_text and "|" in original_text and original_text.count("|") > 10:
            fmt_score -= 2
            fmt_lost.append("Original document contained complex pipe/table columns (-2 pts).")
            formatting_issues.append(FormattingIssue(
                severity="medium", issue="Source upload used table or column layouts.",
                recommendation="Export via single-column ATS templates after review for cleanest parsing.",
            ))

    fmt_score = max(0, min(10, fmt_score))

    overall_score = max(
        0,
        min(
            100,
            structure_score + skills_score + keyword_score + content_quality_score + exp_proj_score + fmt_score,
        ),
    )

    category_details = [
        ATSCategoryDetail(
            key="resume_structure", label="Resume Structure",
            score=structure_score, max_score=20,
            reasons_for_lost_points=structure_lost, how_to_improve=structure_tips,
        ),
        ATSCategoryDetail(
            key="relevant_skills", label="Relevant Skills",
            score=skills_score, max_score=20,
            reasons_for_lost_points=skills_lost, how_to_improve=skills_tips,
        ),
        ATSCategoryDetail(
            key="keyword_coverage", label="Keyword Coverage",
            score=keyword_score, max_score=20,
            reasons_for_lost_points=keyword_lost, how_to_improve=keyword_tips,
        ),
        ATSCategoryDetail(
            key="content_quality", label="Content Quality",
            score=content_quality_score, max_score=15,
            reasons_for_lost_points=quality_lost, how_to_improve=quality_tips,
        ),
        ATSCategoryDetail(
            key="experience_project_quality", label="Experience / Project Presentation",
            score=exp_proj_score, max_score=15,
            reasons_for_lost_points=exp_proj_lost, how_to_improve=exp_proj_tips,
        ),
        ATSCategoryDetail(
            key="formatting_compatibility", label="Formatting Compatibility",
            score=fmt_score, max_score=10,
            reasons_for_lost_points=fmt_lost, how_to_improve=fmt_tips,
        ),
    ]

    return ATSAnalysisResponse(
        resume_id=resume_id,
        user_id=user_id,
        overall_score=overall_score,
        breakdown={
            "resume_structure": structure_score,
            "relevant_skills": skills_score,
            "keyword_coverage": keyword_score,
            "content_quality": content_quality_score,
            "experience_project_quality": exp_proj_score,
            "formatting_compatibility": fmt_score,
        },
        category_details=category_details,
        fresher_evaluated=fresher_evaluated,
        repeated_phrases=repeated_phrases,
        weak_verbs_found=weak_verbs_found,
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
