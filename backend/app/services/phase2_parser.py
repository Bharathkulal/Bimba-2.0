"""
app/services/phase2_parser.py
-----------------------------
Phase 2: AI Parsing + Source-to-Output Mapping + Complete Content Verification Engine.

Pipeline:
  Phase 1 Extracted Content
    -> Content Normalization
    -> Section Detection (standard + unfamiliar/custom sections)
    -> Chunked AI Resume Parsing (Gemini -> Groq -> OpenRouter via ai_gateway)
    -> Structured Data Generation + Anti-Fabrication Guardrails
    -> Source-to-Output Content Mapping (page, section, verbatim source_text, confidence)
    -> Content Verification & Missing Content Detection
    -> Content Coverage & Parsing Quality Report
    -> User Review & Explicit Approval

CRITICAL RULE: Never silently delete, skip, truncate, or fabricate resume content.
"""
from __future__ import annotations

import hashlib
import html
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

from app.schemas.resume import (
    AchievementItem,
    CertificationItem,
    ContentVerificationItem,
    ContentVerificationReport,
    CustomSection,
    EducationItem,
    ExperienceItem,
    ExtractedPage,
    FormattingConfig,
    PersonalInfo,
    Phase2AdditionalInfo,
    Phase2CertificationItem,
    Phase2ContentResolutionAction,
    Phase2CustomSection,
    Phase2EducationItem,
    Phase2InternshipItem,
    Phase2ParsedResume,
    Phase2PersonalInfo,
    Phase2ProfessionalSummary,
    Phase2ProjectItem,
    Phase2StageInfo,
    Phase2TechnicalSkills,
    Phase2WorkExperienceItem,
    ProjectItem,
    ResumeData,
    SectionConfidenceSummary,
    SourceMappingEntry,
    TechnicalSkills,
    UncategorizedContentItem,
)
from app.services.ai_service import AIGateway, AIGatewayUnavailableError, ai_gateway

logger = logging.getLogger(__name__)

MAX_CHUNK_CHARS = 5200

_STOPWORDS = {
    "a", "an", "the", "and", "or", "in", "on", "at", "to", "for", "of", "with",
    "by", "from", "as", "is", "are", "was", "were", "be", "been", "this", "that",
}

_STANDARD_HEADING_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("summary", re.compile(r"^(?:professional\s+)?(?:summary|profile|career\s+objective|objective|about\s+me|career\s+profile|personal\s+introduction)$", re.I)),
    ("education", re.compile(r"^(?:education(?:al)?(?:\s+qualifications|\s+background)?|academic\s+(?:credentials?|background|profile))$", re.I)),
    ("work_experience", re.compile(r"^(?:work\s+|professional\s+|industry\s+)?(?:experience|employment(?:\s+history)?|career\s+history)$", re.I)),
    ("internships", re.compile(r"^internships?(?:\s+experience|\s+&\s+training)?$", re.I)),
    ("projects", re.compile(r"^(?:academic\s+|personal\s+|key\s+|major\s+|selected\s+)?projects?(?:\s+experience)?$", re.I)),
    ("technical_skills", re.compile(r"^(?:technical\s+)?skills(?:\s*&\s*(?:tools|competencies|technologies))?|core\s+competencies|tech\s+stack|technologies$", re.I)),
    ("soft_skills", re.compile(r"^(?:soft|interpersonal|core\s+soft)\s+skills$", re.I)),
    ("certifications", re.compile(r"^(?:certifications?|licenses?(?:\s*&\s*certifications?)?|courses\s*&\s*certifications?)$", re.I)),
    ("achievements", re.compile(r"^(?:achievements?|honors?(?:\s*&\s*awards?)?|awards?(?:\s*&\s*honors?)?)$", re.I)),
    ("publications", re.compile(r"^(?:publications?|research(?:\s+papers|\s+experience)?|papers)$", re.I)),
    ("volunteer", re.compile(r"^(?:volunteer(?:ing)?(?:\s+experience)?|community\s+involvement)$", re.I)),
    ("languages", re.compile(r"^languages?(?:\s+known)?$", re.I)),
    ("hobbies", re.compile(r"^(?:hobbies|interests|hobbies\s*&\s*interests|extracurricular(?:\s+activities)?)$", re.I)),
    ("positions", re.compile(r"^(?:positions?\s+of\s+responsibility|leadership(?:\s+roles)?)$", re.I)),
    ("memberships", re.compile(r"^(?:professional\s+)?memberships?|affiliations?$", re.I)),
    ("references", re.compile(r"^references?$", re.I)),
]


@dataclass
class RawContentUnit:
    item_id: str
    page_number: int
    text: str
    detected_section: str
    is_custom_section: bool
    ocr_used: bool
    is_unreadable: bool
    is_heading: bool


def build_initial_phase2_stages() -> List[Phase2StageInfo]:
    return [
        Phase2StageInfo(key="reading_extracted_content", label="Reading extracted content", status="pending"),
        Phase2StageInfo(key="identifying_sections", label="Identifying resume sections", status="pending"),
        Phase2StageInfo(key="extracting_structured_info", label="Extracting structured information", status="pending"),
        Phase2StageInfo(key="mapping_original_content", label="Mapping original content", status="pending"),
        Phase2StageInfo(key="verifying_completeness", label="Verifying content completeness", status="pending"),
        Phase2StageInfo(key="preparing_review", label="Preparing your review", status="pending"),
    ]


def _normalize_for_match(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _meaningful_tokens(text: str) -> List[str]:
    tokens = re.findall(r"[a-z0-9][a-z0-9+#._/-]*", (text or "").lower())
    return [t for t in tokens if len(t) > 1 and t not in _STOPWORDS]


def _extract_numeric_tokens(text: str) -> List[str]:
    return re.findall(r"\b\d+(?:\.\d+)?%?\b", text or "")


def _is_garbled_ocr_line(line: str, ocr_used: bool) -> bool:
    if "\ufffd" in line:
        return True
    if not ocr_used:
        return False
    stripped = line.strip()
    if len(stripped) < 4:
        return False
    alnum = sum(c.isalnum() for c in stripped)
    non_space = sum(not c.isspace() for c in stripped)
    if non_space == 0:
        return False
    ratio = alnum / non_space
    # Heavy symbol noise in OCR line
    return ratio < 0.42 and len(re.findall(r"[A-Za-z]{3,}", stripped)) == 0


def _detect_heading_category(line: str) -> Tuple[Optional[str], bool]:
    """
    Determine whether a standalone line looks like a standard section heading
    or an unfamiliar custom section heading. Returns (section_name, is_custom).
    """
    cleaned = re.sub(r"^[\-\*•\s]+", "", line).strip()
    cleaned_no_colon = re.sub(r"[:\-_|]+$", "", cleaned).strip()
    if not cleaned_no_colon or len(cleaned_no_colon) > 52:
        return None, False
    if "@" in cleaned_no_colon or "http" in cleaned_no_colon.lower() or len(cleaned_no_colon.split()) > 6:
        return None, False

    for sec_key, pattern in _STANDARD_HEADING_PATTERNS:
        if pattern.match(cleaned_no_colon):
            return sec_key, False

    # Detect custom unfamiliar headings: e.g. "PATENTS", "Hackathons & Talks:", "OPEN SOURCE CONTRIBUTIONS"
    words = cleaned_no_colon.split()
    is_all_caps = cleaned_no_colon.isupper() and any(c.isalpha() for c in cleaned_no_colon) and len(words) <= 5
    ends_with_colon = line.strip().endswith(":") and 1 <= len(words) <= 4 and cleaned_no_colon[0].isupper()
    if (is_all_caps or ends_with_colon) and not re.search(r"\d{4}", cleaned_no_colon):
        # Ignore short acronym skill tokens like "SQL" or "API"
        if len(cleaned_no_colon) >= 5:
            return cleaned_no_colon, True

    return None, False


def normalize_and_segment_pages(
    pages: List[ExtractedPage],
    original_text: str,
) -> Tuple[List[ExtractedPage], List[RawContentUnit], List[str]]:
    """
    Stage 1 & Stage 2:
      Normalize Phase 1 pages cleanly, detect standard & custom headings,
      and extract every meaningful line/bullet as a RawContentUnit.
    """
    effective_pages: List[ExtractedPage] = list(pages or [])
    if not effective_pages and (original_text or "").strip():
        norm = original_text.strip()
        effective_pages = [
            ExtractedPage(
                page_number=1,
                text=norm,
                char_count=len(norm),
                word_count=len(re.findall(r"\S+", norm)),
                ocr_used=False,
                links=[],
            )
        ]

    units: List[RawContentUnit] = []
    detected_sections: List[str] = []
    current_section = "Header / Personal Info"
    current_is_custom = False

    for page in effective_pages:
        lines = [ln.strip() for ln in (page.text or "").splitlines()]
        seen_links_header = False
        for idx, raw_line in enumerate(lines):
            if not raw_line or re.match(r"^[-=_*]{3,}$", raw_line):
                continue
            if raw_line.lower() in ("embedded links:", "links:"):
                seen_links_header = True
                continue

            heading_cat, is_custom = _detect_heading_category(raw_line)
            if heading_cat and not seen_links_header:
                current_section = heading_cat
                current_is_custom = is_custom
                if heading_cat not in detected_sections:
                    detected_sections.append(heading_cat)
                digest = hashlib.sha1(f"{page.page_number}:{idx}:{raw_line}".encode("utf-8")).hexdigest()[:10]
                units.append(
                    RawContentUnit(
                        item_id=f"u_{page.page_number}_{digest}",
                        page_number=page.page_number,
                        text=raw_line,
                        detected_section=current_section,
                        is_custom_section=current_is_custom,
                        ocr_used=page.ocr_used,
                        is_unreadable=False,
                        is_heading=True,
                    )
                )
                continue

            # Regular content line / bullet
            clean_text = re.sub(r"^-\s+", "", raw_line).strip()
            if not clean_text:
                continue

            is_unreadable = _is_garbled_ocr_line(clean_text, page.ocr_used)
            digest = hashlib.sha1(f"{page.page_number}:{idx}:{clean_text}".encode("utf-8")).hexdigest()[:10]
            units.append(
                RawContentUnit(
                    item_id=f"u_{page.page_number}_{digest}",
                    page_number=page.page_number,
                    text=clean_text,
                    detected_section=current_section,
                    is_custom_section=current_is_custom,
                    ocr_used=page.ocr_used,
                    is_unreadable=is_unreadable,
                    is_heading=False,
                )
            )

        # Ensure any page.links missing from page.text are also tracked
        for link_idx, url in enumerate(page.links or []):
            if url and url.lower() not in (page.text or "").lower():
                digest = hashlib.sha1(f"link:{page.page_number}:{link_idx}:{url}".encode("utf-8")).hexdigest()[:10]
                units.append(
                    RawContentUnit(
                        item_id=f"u_{page.page_number}_{digest}",
                        page_number=page.page_number,
                        text=url,
                        detected_section="Header / Personal Info",
                        is_custom_section=False,
                        ocr_used=page.ocr_used,
                        is_unreadable=False,
                        is_heading=False,
                    )
                )

    return effective_pages, units, detected_sections


# ── Stage 3: Chunked AI Parsing + JSON Retry + Anti-Fabrication ───────────────

_PHASE2_SYSTEM_PROMPT = """You are an exact, zero-fabrication Resume Intelligence Parser for BIMBA AI 2.0.
Your job is to convert the provided resume chunk into structured JSON while preserving 100% of original resume information.

STRICT NON-NEGOTIABLE RULES:
1. NEVER invent, guess, extrapolate, or assume missing personal details, company names, colleges, dates, graduation years, GPAs, skills, job titles, or project titles.
2. NEVER rewrite or embellish sentences — preserve exact wording and original numerical values.
3. If a field (like project_title, start_date, end_date, location, cgpa_or_percentage, credential_id) is NOT explicitly stated, return null (or [] for arrays).
4. Keep the exact `source_page` integer from the `[PAGE N]` tag where that item appeared, and quote verbatim `source_text` from the input.
5. If a section has an unfamiliar heading (e.g. Patents, Hackathons, Conferences, Teaching), preserve it in `custom_sections` — NEVER discard it.
6. If any meaningful text cannot be confidently assigned to a standard section or custom section, put it in `uncategorized_content`.
7. Never drop repeated information automatically; capture each block faithfully.

Return ONLY a valid JSON object matching this exact top-level structure:
{
  "personal_info": {
    "full_name": null, "email": null, "phone": null, "location": null,
    "headline": null, "linkedin": null, "github": null, "portfolio": null,
    "other_links": [], "source_page": 1, "source_text": ""
  },
  "professional_summary": {
    "career_objective": null, "professional_summary": null,
    "personal_introduction": null, "career_profile": null,
    "source_page": null, "source_text": ""
  },
  "education": [
    {
      "institution": null, "degree": null, "course": null, "specialization": null,
      "start_date": null, "end_date": null, "graduation_year": null,
      "cgpa_or_percentage": null, "relevant_details": [],
      "source_page": 1, "source_text": "", "source_section": ""
    }
  ],
  "work_experience": [
    {
      "company_name": null, "job_title": null, "employment_type": null, "location": null,
      "start_date": null, "end_date": null, "current": false,
      "responsibilities": [], "achievements": [], "technologies_used": [], "project_contributions": [],
      "source_page": 1, "source_text": "", "source_section": ""
    }
  ],
  "internships": [
    {
      "organization": null, "internship_title": null, "duration": null,
      "start_date": null, "end_date": null, "location": null,
      "responsibilities": [], "technologies": [], "achievements": [], "description": null,
      "source_page": 1, "source_text": "", "source_section": ""
    }
  ],
  "projects": [
    {
      "project_title": null, "description": null, "technologies_used": [], "project_role": null,
      "key_features": [], "achievements": [], "github_url": null, "live_url": null,
      "start_date": null, "end_date": null,
      "source_page": 1, "source_text": "", "source_section": ""
    }
  ],
  "technical_skills": {
    "programming_languages": [], "frameworks": [], "libraries": [], "databases": [],
    "developer_tools": [], "cloud_technologies": [], "ai_ml_technologies": [], "other_technical_skills": [],
    "source_page": null, "source_text": "", "source_section": ""
  },
  "soft_skills": [],
  "certifications": [
    {
      "certification_name": null, "issuing_organization": null, "issue_date": null,
      "expiry_date": null, "credential_id": null, "credential_url": null,
      "source_page": 1, "source_text": "", "source_section": ""
    }
  ],
  "additional_information": {
    "achievements": [], "awards": [], "publications": [], "research": [],
    "volunteer_experience": [], "languages": [], "hobbies": [],
    "positions_of_responsibility": [], "professional_memberships": [],
    "references": [], "other_information": [],
    "source_page": null, "source_text": ""
  },
  "custom_sections": [
    {
      "section_title": "", "items": [], "raw_text": "",
      "source_page": 1, "source_text": ""
    }
  ],
  "uncategorized_content": [
    {
      "text": "", "source_page": 1, "source_section": "", "reason": ""
    }
  ]
}"""


def build_resume_chunks(pages: List[ExtractedPage], max_chars: int = MAX_CHUNK_CHARS) -> List[str]:
    """
    Split multi-page resumes into bounded chunks with explicit [PAGE N] markers
    so long 5-15+ page resumes are processed completely without silent truncation.
    """
    chunks: List[str] = []
    current_parts: List[str] = []
    current_len = 0

    for page in pages:
        header = f"[PAGE {page.page_number}]"
        if page.ocr_used:
            header += " [OCR]"
        page_block = f"{header}\n{page.text.strip()}"
        if page.links:
            page_block += f"\nEmbedded URLs on Page {page.page_number}: " + ", ".join(page.links)

        if len(page_block) <= max_chars:
            if current_parts and current_len + len(page_block) + 2 > max_chars:
                chunks.append("\n\n".join(current_parts))
                current_parts = [page_block]
                current_len = len(page_block)
            else:
                current_parts.append(page_block)
                current_len += len(page_block) + 2
        else:
            # Flush existing buffer first
            if current_parts:
                chunks.append("\n\n".join(current_parts))
                current_parts = []
                current_len = 0
            # Split oversized single page across line boundaries preserving [PAGE N] tag
            lines = page.text.splitlines()
            sub_buf: List[str] = [header]
            sub_len = len(header)
            for ln in lines:
                if sub_len + len(ln) + 1 > max_chars and len(sub_buf) > 1:
                    chunks.append("\n".join(sub_buf))
                    sub_buf = [f"[PAGE {page.page_number} CONT]", ln]
                    sub_len = len(sub_buf[0]) + len(ln) + 1
                else:
                    sub_buf.append(ln)
                    sub_len += len(ln) + 1
            if len(sub_buf) > 1:
                chunks.append("\n".join(sub_buf))

    if current_parts:
        chunks.append("\n\n".join(current_parts))

    return chunks


def _as_str_list(val: Any) -> List[str]:
    if val is None:
        return []
    if isinstance(val, str):
        parts = [p.strip(" -\t") for p in re.split(r"[\n,;]+", val) if p.strip(" -\t")]
        return parts
    if isinstance(val, list):
        out: List[str] = []
        for item in val:
            if item is None:
                continue
            s = str(item).strip()
            if s:
                out.append(s)
        return out
    return [str(val).strip()] if str(val).strip() else []


def _as_opt_str(val: Any) -> Optional[str]:
    if val is None:
        return None
    s = str(val).strip()
    return s if s else None


def _coerce_chunk_json(raw: Dict[str, Any]) -> Phase2ParsedResume:
    """Coerce minor type variations from LLM outputs before strict Pydantic validation."""
    data = dict(raw or {})

    # Personal Info
    pi_raw = data.get("personal_info") or {}
    if isinstance(pi_raw, dict):
        pi = {
            "full_name": _as_opt_str(pi_raw.get("full_name")),
            "email": _as_opt_str(pi_raw.get("email")),
            "phone": _as_opt_str(pi_raw.get("phone")),
            "location": _as_opt_str(pi_raw.get("location")),
            "headline": _as_opt_str(pi_raw.get("headline")),
            "linkedin": _as_opt_str(pi_raw.get("linkedin")),
            "github": _as_opt_str(pi_raw.get("github")),
            "portfolio": _as_opt_str(pi_raw.get("portfolio")),
            "other_links": _as_str_list(pi_raw.get("other_links")),
            "source_page": pi_raw.get("source_page"),
            "source_text": str(pi_raw.get("source_text") or ""),
        }
    else:
        pi = {}

    # Summary
    sum_raw = data.get("professional_summary") or {}
    if isinstance(sum_raw, str):
        sum_dict = {"professional_summary": _as_opt_str(sum_raw), "source_text": sum_raw}
    elif isinstance(sum_raw, dict):
        sum_dict = {
            "career_objective": _as_opt_str(sum_raw.get("career_objective")),
            "professional_summary": _as_opt_str(sum_raw.get("professional_summary")),
            "personal_introduction": _as_opt_str(sum_raw.get("personal_introduction")),
            "career_profile": _as_opt_str(sum_raw.get("career_profile")),
            "source_page": sum_raw.get("source_page"),
            "source_text": str(sum_raw.get("source_text") or ""),
            "source_section": str(sum_raw.get("source_section") or ""),
        }
    else:
        sum_dict = {}

    # Education
    edu_out = []
    for item in data.get("education") or []:
        if not isinstance(item, dict):
            continue
        edu_out.append({
            "institution": _as_opt_str(item.get("institution")),
            "degree": _as_opt_str(item.get("degree")),
            "course": _as_opt_str(item.get("course")),
            "specialization": _as_opt_str(item.get("specialization")),
            "start_date": _as_opt_str(item.get("start_date")),
            "end_date": _as_opt_str(item.get("end_date")),
            "graduation_year": _as_opt_str(item.get("graduation_year")),
            "cgpa_or_percentage": _as_opt_str(item.get("cgpa_or_percentage")),
            "relevant_details": _as_str_list(item.get("relevant_details")),
            "source_page": item.get("source_page"),
            "source_text": str(item.get("source_text") or ""),
            "source_section": str(item.get("source_section") or ""),
        })

    # Work Experience
    exp_out = []
    for item in data.get("work_experience") or []:
        if not isinstance(item, dict):
            continue
        exp_out.append({
            "company_name": _as_opt_str(item.get("company_name") or item.get("company")),
            "job_title": _as_opt_str(item.get("job_title") or item.get("role") or item.get("title")),
            "employment_type": _as_opt_str(item.get("employment_type")),
            "location": _as_opt_str(item.get("location")),
            "start_date": _as_opt_str(item.get("start_date")),
            "end_date": _as_opt_str(item.get("end_date")),
            "current": bool(item.get("current", False)),
            "responsibilities": _as_str_list(item.get("responsibilities")),
            "achievements": _as_str_list(item.get("achievements")),
            "technologies_used": _as_str_list(item.get("technologies_used")),
            "project_contributions": _as_str_list(item.get("project_contributions")),
            "source_page": item.get("source_page"),
            "source_text": str(item.get("source_text") or ""),
            "source_section": str(item.get("source_section") or ""),
        })

    # Internships
    intern_out = []
    for item in data.get("internships") or []:
        if not isinstance(item, dict):
            continue
        intern_out.append({
            "organization": _as_opt_str(item.get("organization") or item.get("company")),
            "internship_title": _as_opt_str(item.get("internship_title") or item.get("title") or item.get("role")),
            "duration": _as_opt_str(item.get("duration")),
            "start_date": _as_opt_str(item.get("start_date")),
            "end_date": _as_opt_str(item.get("end_date")),
            "location": _as_opt_str(item.get("location")),
            "responsibilities": _as_str_list(item.get("responsibilities")),
            "technologies": _as_str_list(item.get("technologies")),
            "achievements": _as_str_list(item.get("achievements")),
            "description": _as_opt_str(item.get("description")),
            "source_page": item.get("source_page"),
            "source_text": str(item.get("source_text") or ""),
            "source_section": str(item.get("source_section") or ""),
        })

    # Projects
    proj_out = []
    for item in data.get("projects") or []:
        if not isinstance(item, dict):
            continue
        proj_out.append({
            "project_title": _as_opt_str(item.get("project_title") or item.get("title") or item.get("name")),
            "description": _as_opt_str(item.get("description")),
            "technologies_used": _as_str_list(item.get("technologies_used") or item.get("technologies")),
            "project_role": _as_opt_str(item.get("project_role") or item.get("role")),
            "key_features": _as_str_list(item.get("key_features")),
            "achievements": _as_str_list(item.get("achievements")),
            "github_url": _as_opt_str(item.get("github_url")),
            "live_url": _as_opt_str(item.get("live_url")),
            "start_date": _as_opt_str(item.get("start_date")),
            "end_date": _as_opt_str(item.get("end_date")),
            "source_page": item.get("source_page"),
            "source_text": str(item.get("source_text") or ""),
            "source_section": str(item.get("source_section") or ""),
        })

    # Technical Skills
    ts_raw = data.get("technical_skills") or {}
    ts_dict = {
        "programming_languages": _as_str_list(ts_raw.get("programming_languages") if isinstance(ts_raw, dict) else []),
        "frameworks": _as_str_list(ts_raw.get("frameworks") if isinstance(ts_raw, dict) else []),
        "libraries": _as_str_list(ts_raw.get("libraries") if isinstance(ts_raw, dict) else []),
        "databases": _as_str_list(ts_raw.get("databases") if isinstance(ts_raw, dict) else []),
        "developer_tools": _as_str_list(ts_raw.get("developer_tools") if isinstance(ts_raw, dict) else []),
        "cloud_technologies": _as_str_list(ts_raw.get("cloud_technologies") if isinstance(ts_raw, dict) else []),
        "ai_ml_technologies": _as_str_list(ts_raw.get("ai_ml_technologies") if isinstance(ts_raw, dict) else []),
        "other_technical_skills": _as_str_list(ts_raw.get("other_technical_skills") if isinstance(ts_raw, dict) else ts_raw),
        "source_page": ts_raw.get("source_page") if isinstance(ts_raw, dict) else None,
        "source_text": str(ts_raw.get("source_text") or "") if isinstance(ts_raw, dict) else "",
        "source_section": str(ts_raw.get("source_section") or "") if isinstance(ts_raw, dict) else "",
    }

    # Certifications
    cert_out = []
    for item in data.get("certifications") or []:
        if not isinstance(item, dict):
            continue
        cert_out.append({
            "certification_name": _as_opt_str(item.get("certification_name") or item.get("name")),
            "issuing_organization": _as_opt_str(item.get("issuing_organization") or item.get("issuer")),
            "issue_date": _as_opt_str(item.get("issue_date") or item.get("date")),
            "expiry_date": _as_opt_str(item.get("expiry_date")),
            "credential_id": _as_opt_str(item.get("credential_id")),
            "credential_url": _as_opt_str(item.get("credential_url") or item.get("url")),
            "source_page": item.get("source_page"),
            "source_text": str(item.get("source_text") or ""),
            "source_section": str(item.get("source_section") or ""),
        })

    # Additional info
    add_raw = data.get("additional_information") or {}
    if not isinstance(add_raw, dict):
        add_raw = {}
    add_dict = {
        "achievements": _as_str_list(add_raw.get("achievements")),
        "awards": _as_str_list(add_raw.get("awards")),
        "publications": _as_str_list(add_raw.get("publications")),
        "research": _as_str_list(add_raw.get("research")),
        "volunteer_experience": _as_str_list(add_raw.get("volunteer_experience")),
        "languages": _as_str_list(add_raw.get("languages")),
        "hobbies": _as_str_list(add_raw.get("hobbies")),
        "positions_of_responsibility": _as_str_list(add_raw.get("positions_of_responsibility")),
        "professional_memberships": _as_str_list(add_raw.get("professional_memberships")),
        "references": _as_str_list(add_raw.get("references")),
        "other_information": _as_str_list(add_raw.get("other_information")),
        "source_page": add_raw.get("source_page"),
        "source_text": str(add_raw.get("source_text") or ""),
    }

    # Custom sections
    custom_out = []
    for item in data.get("custom_sections") or []:
        if not isinstance(item, dict):
            continue
        title = str(item.get("section_title") or item.get("title") or "").strip()
        items_list = _as_str_list(item.get("items"))
        raw_t = str(item.get("raw_text") or "").strip()
        if title or items_list or raw_t:
            custom_out.append({
                "section_title": title or "Custom Section",
                "items": items_list,
                "raw_text": raw_t,
                "source_page": item.get("source_page"),
                "source_text": str(item.get("source_text") or raw_t),
            })

    # Uncategorized content
    uncat_out = []
    for item in data.get("uncategorized_content") or []:
        if isinstance(item, str) and item.strip():
            uncat_out.append({"text": item.strip()})
        elif isinstance(item, dict) and str(item.get("text") or "").strip():
            uncat_out.append({
                "text": str(item["text"]).strip(),
                "source_page": item.get("source_page"),
                "source_section": str(item.get("source_section") or ""),
                "reason": str(item.get("reason") or "Preserved verbatim without forced categorization."),
            })

    return Phase2ParsedResume.model_validate({
        "personal_info": pi,
        "professional_summary": sum_dict,
        "education": edu_out,
        "work_experience": exp_out,
        "internships": intern_out,
        "projects": proj_out,
        "technical_skills": ts_dict,
        "soft_skills": _as_str_list(data.get("soft_skills")),
        "certifications": cert_out,
        "additional_information": add_dict,
        "custom_sections": custom_out,
        "uncategorized_content": uncat_out,
    })


def _merge_str_lists_preserve_order(*lists: List[str], dedupe_case_insensitive: bool = True) -> List[str]:
    seen: set[str] = set()
    merged: List[str] = []
    for lst in lists:
        for item in lst:
            s = str(item).strip()
            if not s:
                continue
            key = s.lower() if dedupe_case_insensitive else s
            if key not in seen:
                seen.add(key)
                merged.append(s)
    return merged


def merge_phase2_chunks(chunks: List[Phase2ParsedResume]) -> Phase2ParsedResume:
    """Merge multi-chunk LLM outputs across all pages without dropping content."""
    if not chunks:
        return Phase2ParsedResume()
    if len(chunks) == 1:
        return chunks[0]

    merged = chunks[0].model_copy(deep=True)
    for ch in chunks[1:]:
        # Personal info: fill nulls, combine other_links
        for field_name in ("full_name", "email", "phone", "location", "headline", "linkedin", "github", "portfolio"):
            if not getattr(merged.personal_info, field_name) and getattr(ch.personal_info, field_name):
                setattr(merged.personal_info, field_name, getattr(ch.personal_info, field_name))
        merged.personal_info.other_links = _merge_str_lists_preserve_order(
            merged.personal_info.other_links, ch.personal_info.other_links
        )
        if not merged.personal_info.source_text and ch.personal_info.source_text:
            merged.personal_info.source_text = ch.personal_info.source_text
            merged.personal_info.source_page = ch.personal_info.source_page

        # Professional summary: concatenate distinct multi-page text if present
        for sf in ("career_objective", "professional_summary", "personal_introduction", "career_profile"):
            existing_val = getattr(merged.professional_summary, sf)
            new_val = getattr(ch.professional_summary, sf)
            if new_val and not existing_val:
                setattr(merged.professional_summary, sf, new_val)
            elif new_val and existing_val and new_val.lower() not in existing_val.lower():
                setattr(merged.professional_summary, sf, f"{existing_val} {new_val}".strip())

        merged.education.extend(ch.education)
        merged.work_experience.extend(ch.work_experience)
        merged.internships.extend(ch.internships)
        merged.projects.extend(ch.projects)
        merged.certifications.extend(ch.certifications)
        merged.custom_sections.extend(ch.custom_sections)
        merged.uncategorized_content.extend(ch.uncategorized_content)

        # Skills
        for bucket in (
            "programming_languages",
            "frameworks",
            "libraries",
            "databases",
            "developer_tools",
            "cloud_technologies",
            "ai_ml_technologies",
            "other_technical_skills",
        ):
            setattr(
                merged.technical_skills,
                bucket,
                _merge_str_lists_preserve_order(
                    getattr(merged.technical_skills, bucket),
                    getattr(ch.technical_skills, bucket),
                ),
            )
        merged.soft_skills = _merge_str_lists_preserve_order(merged.soft_skills, ch.soft_skills)

        # Additional info (keep non-empty items; don't delete potential duplicates blindly across chunks except identical chunk overlaps)
        for af in (
            "achievements", "awards", "publications", "research",
            "volunteer_experience", "languages", "hobbies",
            "positions_of_responsibility", "professional_memberships",
            "references", "other_information",
        ):
            existing_vals = list(getattr(merged.additional_information, af))
            existing_vals.extend(getattr(ch.additional_information, af))
            setattr(merged.additional_information, af, existing_vals)

    return merged


def _token_present_in_source(value: Optional[str], original_norm: str, original_raw_lower: str) -> bool:
    if not value:
        return True
    val = value.strip()
    if not val:
        return True
    if val.lower() in original_raw_lower:
        return True
    val_norm = _normalize_for_match(val)
    if val_norm and val_norm in original_norm:
        return True
    # Digit-only check for phones / years / percentages
    digits = re.sub(r"\D", "", val)
    if digits and len(digits) >= 4:
        orig_digits = re.sub(r"\D", "", original_raw_lower)
        if digits in orig_digits:
            return True
    # Check meaningful token overlap (>= 75% tokens appear in source)
    toks = _meaningful_tokens(val)
    if toks:
        orig_tok_set = set(_meaningful_tokens(original_raw_lower))
        hits = sum(1 for t in toks if t in orig_tok_set)
        return (hits / len(toks)) >= 0.70
    return False


def enforce_anti_fabrication(parsed: Phase2ParsedResume, original_text: str) -> List[str]:
    """
    Deterministic check verifying dates, numeric values, contact details, and entities
    against `original_text` so fabricated hallucinations are stripped or flagged for review.
    """
    notes: List[str] = []
    orig_lower = (original_text or "").lower()
    orig_norm = _normalize_for_match(original_text)

    # Check Personal Info scalar fields
    pi = parsed.personal_info
    for scalar in ("email", "phone", "linkedin", "github", "portfolio"):
        val = getattr(pi, scalar)
        if val and not _token_present_in_source(val, orig_norm, orig_lower):
            notes.append(f"Removed unverified personal_info.{scalar} '{val}' not present in extracted text.")
            setattr(pi, scalar, None)

    # Guard dates/GPAs/years in Education, Experience, Internships, Projects, Certifications
    def _guard_dates_and_nums(obj: Any, fields: Tuple[str, ...], label: str) -> bool:
        had_issue = False
        for fname in fields:
            val = getattr(obj, fname, None)
            if not val:
                continue
            nums = _extract_numeric_tokens(val)
            for num in nums:
                if num.lower() not in orig_lower and re.sub(r"\D", "", num) not in re.sub(r"\D", "", orig_lower):
                    notes.append(f"Cleared unverified numeric/date field '{fname}={val}' in {label}.")
                    setattr(obj, fname, None)
                    had_issue = True
                    break
        return had_issue

    for idx, edu in enumerate(parsed.education):
        if _guard_dates_and_nums(edu, ("start_date", "end_date", "graduation_year", "cgpa_or_percentage"), f"education[{idx}]"):
            edu.verification_status = "ambiguous"

    for idx, exp in enumerate(parsed.work_experience):
        if _guard_dates_and_nums(exp, ("start_date", "end_date"), f"work_experience[{idx}]"):
            exp.verification_status = "ambiguous"

    for idx, intern in enumerate(parsed.internships):
        if _guard_dates_and_nums(intern, ("start_date", "end_date", "duration"), f"internships[{idx}]"):
            intern.verification_status = "ambiguous"

    for idx, proj in enumerate(parsed.projects):
        if _guard_dates_and_nums(proj, ("start_date", "end_date"), f"projects[{idx}]"):
            proj.verification_status = "ambiguous"

    for idx, cert in enumerate(parsed.certifications):
        if _guard_dates_and_nums(cert, ("issue_date", "expiry_date", "credential_id"), f"certifications[{idx}]"):
            cert.verification_status = "ambiguous"

    return notes


# ── Stage 4: Source-to-Output Content Mapping ─────────────────────────────────

def _locate_best_source(
    candidate_snippets: List[Optional[str]],
    pages: List[ExtractedPage],
    content_units: List[RawContentUnit],
    hint_page: Optional[int] = None,
) -> Tuple[int, str, str, int, str, List[str]]:
    """
    Find exact verbatim `source_text`, 1-based `source_page`, `source_section`,
    computed `confidence` (0..100), `verification_status`, and `confidence_signals`.
    """
    clean_snippets = [str(s).strip() for s in candidate_snippets if s and str(s).strip()]
    joined_query = " ".join(clean_snippets)
    query_tokens = _meaningful_tokens(joined_query)
    signals: List[str] = []

    if not joined_query or not pages:
        return hint_page or 1, "", "", 40, "needs_review", ["Insufficient text to verify against source pages"]

    best_page = hint_page or pages[0].page_number
    best_unit_text = ""
    best_section = ""
    best_score = 0.0

    # 1. Exact or high-overlap line match across units
    norm_snippets = [_normalize_for_match(s) for s in clean_snippets if len(_normalize_for_match(s)) >= 3]
    matched_units: List[Tuple[int, RawContentUnit]] = []

    for unit in content_units:
        if unit.is_heading:
            continue
        u_norm = _normalize_for_match(unit.text)
        if not u_norm:
            continue
        u_tokens = set(_meaningful_tokens(unit.text))
        score = 0.0

        for ns in norm_snippets:
            if ns in u_norm or (len(u_norm) >= 10 and u_norm in ns):
                score = max(score, 0.95)
        if query_tokens and u_tokens:
            overlap = len(set(query_tokens) & u_tokens) / max(1, min(len(set(query_tokens)), len(u_tokens)))
            score = max(score, overlap * 0.85)

        if hint_page and unit.page_number == hint_page and score > 0.35:
            score += 0.05

        if score >= 0.45:
            matched_units.append((int(score * 100), unit))
        if score > best_score:
            best_score = score
            best_page = unit.page_number
            best_unit_text = unit.text
            best_section = unit.detected_section

    # Gather multi-line verbatim source_text from matching units on best_page
    same_page_matches = [u.text for _, u in matched_units if u.page_number == best_page]
    if same_page_matches:
        deduped_lines = _merge_str_lists_preserve_order(same_page_matches[:5], dedupe_case_insensitive=False)
        verbatim_source = "\n".join(deduped_lines)
    else:
        verbatim_source = best_unit_text

    # 2. Check numeric/date preservation against best_page text
    page_obj = next((p for p in pages if p.page_number == best_page), pages[0])
    page_lower = (page_obj.text or "").lower()
    query_nums = _extract_numeric_tokens(joined_query)
    nums_verified = all(num.lower() in page_lower for num in query_nums) if query_nums else True

    # Deterministic confidence calculation from validation signals
    if best_score >= 0.90:
        conf = 78
        signals.append(f"Verbatim match verified on Page {best_page}")
    elif best_score >= 0.65:
        conf = 64
        signals.append(f"High token overlap ({int(best_score * 100)}%) on Page {best_page}")
    elif best_score >= 0.40:
        conf = 48
        signals.append(f"Partial overlap ({int(best_score * 100)}%) on Page {best_page}")
    else:
        conf = 28
        signals.append("Low match against extracted page lines")

    if nums_verified:
        conf += 14
        if query_nums:
            signals.append("All numeric values/dates match source")
    else:
        conf -= 10
        signals.append("Numeric value or date differed from source page")

    if page_obj.ocr_used:
        conf -= 4
        signals.append("Extracted from OCR page")
    else:
        conf += 6

    conf = max(5, min(99, conf))

    if conf >= 82 and best_score >= 0.80 and nums_verified:
        v_status = "verified"
    elif conf >= 62 and nums_verified:
        v_status = "reworded"
    elif conf < 48 or not nums_verified:
        v_status = "ambiguous"
    else:
        v_status = "needs_review"

    return best_page, verbatim_source, best_section, conf, v_status, signals


def build_source_mappings(
    parsed: Phase2ParsedResume,
    pages: List[ExtractedPage],
    content_units: List[RawContentUnit],
) -> List[SourceMappingEntry]:
    """Attach source_page, source_text, confidence & verification status to every structured item."""
    mappings: List[SourceMappingEntry] = []

    # A. Personal Info
    pi = parsed.personal_info
    pi_snippets = [pi.full_name, pi.email, pi.phone, pi.location, pi.headline, pi.linkedin, pi.github, pi.portfolio, *pi.other_links]
    if any(pi_snippets):
        pg, src, sec, conf, st, sigs = _locate_best_source(pi_snippets, pages, content_units, pi.source_page or 1)
        pi.source_page = pg
        if not pi.source_text or len(src) > len(pi.source_text):
            pi.source_text = src or pi.source_text
        pi.confidence = conf
        pi.verification_status = st  # type: ignore[assignment]
        mappings.append(SourceMappingEntry(
            section_key="personal_info",
            item_id="personal_info",
            field_label=pi.full_name or "Personal Information",
            parsed_value={
                "full_name": pi.full_name,
                "email": pi.email,
                "phone": pi.phone,
                "location": pi.location,
                "headline": pi.headline,
                "linkedin": pi.linkedin,
                "github": pi.github,
                "portfolio": pi.portfolio,
                "other_links": pi.other_links,
            },
            source_text=pi.source_text,
            source_page=pg,
            source_section=sec or "Header",
            confidence=conf,
            verification_status=st,  # type: ignore[arg-type]
            confidence_signals=sigs,
            flagged_for_review=conf < 70,
        ))

    # B. Professional Summary
    ps = parsed.professional_summary
    sum_texts = [ps.professional_summary, ps.career_objective, ps.personal_introduction, ps.career_profile]
    if any(sum_texts):
        pg, src, sec, conf, st, sigs = _locate_best_source(sum_texts, pages, content_units, ps.source_page)
        ps.source_page = pg
        ps.source_text = ps.source_text or src
        ps.source_section = ps.source_section or sec
        ps.confidence = conf
        ps.verification_status = st  # type: ignore[assignment]
        mappings.append(SourceMappingEntry(
            section_key="professional_summary",
            item_id="summary",
            field_label="Professional Summary",
            parsed_value=" ".join(s for s in sum_texts if s),
            source_text=ps.source_text,
            source_page=pg,
            source_section=ps.source_section or "Summary",
            confidence=conf,
            verification_status=st,  # type: ignore[arg-type]
            confidence_signals=sigs,
            flagged_for_review=conf < 70,
        ))

    # C. Education
    for idx, edu in enumerate(parsed.education):
        snippets = [edu.institution, edu.degree, edu.course, edu.specialization, edu.graduation_year, edu.cgpa_or_percentage, *edu.relevant_details]
        pg, src, sec, conf, st, sigs = _locate_best_source(snippets, pages, content_units, edu.source_page)
        if edu.verification_status == "ambiguous":
            st = "ambiguous"
            conf = min(conf, 60)
            sigs.append("Flagged ambiguous after stripping unverified numeric/date fields")
        elif not edu.start_date and not edu.end_date and not edu.graduation_year:
            sigs.append("Dates/graduation year absent in original")
            conf = max(25, conf - 8)
            if st == "verified":
                st = "needs_review"
        edu.source_page = pg
        edu.source_text = edu.source_text or src
        edu.source_section = edu.source_section or sec or "Education"
        edu.confidence = conf
        edu.verification_status = st  # type: ignore[assignment]
        mappings.append(SourceMappingEntry(
            section_key="education",
            item_id=edu.id,
            field_label=edu.institution or edu.degree or f"Education #{idx + 1}",
            parsed_value=edu.model_dump(exclude={"source_text", "source_page", "source_section", "confidence", "verification_status"}),
            source_text=edu.source_text,
            source_page=pg,
            source_section=edu.source_section,
            confidence=conf,
            verification_status=st,  # type: ignore[arg-type]
            confidence_signals=sigs,
            flagged_for_review=conf < 70 or st in ("ambiguous", "needs_review"),
        ))

    # D. Work Experience
    for idx, exp in enumerate(parsed.work_experience):
        snippets = [exp.company_name, exp.job_title, exp.start_date, exp.end_date, *exp.responsibilities, *exp.achievements, *exp.technologies_used]
        pg, src, sec, conf, st, sigs = _locate_best_source(snippets, pages, content_units, exp.source_page)
        if exp.verification_status == "ambiguous" or not exp.company_name or not exp.job_title:
            sigs.append("Company, role, or dates ambiguous/unverified")
            conf = max(25, conf - 12)
            st = "ambiguous"
        exp.source_page = pg
        exp.source_text = exp.source_text or src
        exp.source_section = exp.source_section or sec or "Work Experience"
        exp.confidence = conf
        exp.verification_status = st  # type: ignore[assignment]
        mappings.append(SourceMappingEntry(
            section_key="work_experience",
            item_id=exp.id,
            field_label=f"{exp.job_title or 'Role'} — {exp.company_name or 'Company'}",
            parsed_value=exp.model_dump(exclude={"source_text", "source_page", "source_section", "confidence", "verification_status"}),
            source_text=exp.source_text,
            source_page=pg,
            source_section=exp.source_section,
            confidence=conf,
            verification_status=st,  # type: ignore[arg-type]
            confidence_signals=sigs,
            flagged_for_review=conf < 70 or st in ("ambiguous", "needs_review"),
        ))

    # E. Internships
    for idx, intern in enumerate(parsed.internships):
        snippets = [intern.organization, intern.internship_title, intern.duration, intern.description, *intern.responsibilities, *intern.technologies]
        pg, src, sec, conf, st, sigs = _locate_best_source(snippets, pages, content_units, intern.source_page)
        if intern.verification_status == "ambiguous":
            st = "ambiguous"
            conf = min(conf, 60)
        intern.source_page = pg
        intern.source_text = intern.source_text or src
        intern.source_section = intern.source_section or sec or "Internships"
        intern.confidence = conf
        intern.verification_status = st  # type: ignore[assignment]
        mappings.append(SourceMappingEntry(
            section_key="internships",
            item_id=intern.id,
            field_label=f"{intern.internship_title or 'Internship'} — {intern.organization or 'Organization'}",
            parsed_value=intern.model_dump(exclude={"source_text", "source_page", "source_section", "confidence", "verification_status"}),
            source_text=intern.source_text,
            source_page=pg,
            source_section=intern.source_section,
            confidence=conf,
            verification_status=st,  # type: ignore[arg-type]
            confidence_signals=sigs,
            flagged_for_review=conf < 70 or st in ("ambiguous", "needs_review"),
        ))

    # F. Projects
    for idx, proj in enumerate(parsed.projects):
        snippets = [proj.project_title, proj.description, proj.project_role, *proj.technologies_used, *proj.key_features, *proj.achievements, proj.github_url, proj.live_url]
        pg, src, sec, conf, st, sigs = _locate_best_source(snippets, pages, content_units, proj.source_page)
        if proj.verification_status == "ambiguous":
            st = "ambiguous"
            conf = min(conf, 60)
        if not proj.project_title:
            sigs.append("No explicit project title present in original text (preserved as null)")
        proj.source_page = pg
        proj.source_text = proj.source_text or src
        proj.source_section = proj.source_section or sec or "Projects"
        proj.confidence = conf
        proj.verification_status = st  # type: ignore[assignment]
        mappings.append(SourceMappingEntry(
            section_key="projects",
            item_id=proj.id,
            field_label=proj.project_title or f"Project #{idx + 1} (Untitled)",
            parsed_value=proj.model_dump(exclude={"source_text", "source_page", "source_section", "confidence", "verification_status"}),
            source_text=proj.source_text,
            source_page=pg,
            source_section=proj.source_section,
            confidence=conf,
            verification_status=st,  # type: ignore[arg-type]
            confidence_signals=sigs,
            flagged_for_review=conf < 70 or st in ("ambiguous", "needs_review"),
        ))

    # G & H. Skills
    all_tech = parsed.technical_skills.all_unique()
    if all_tech:
        pg, src, sec, conf, st, sigs = _locate_best_source(all_tech[:12], pages, content_units, parsed.technical_skills.source_page)
        parsed.technical_skills.source_page = pg
        parsed.technical_skills.source_text = parsed.technical_skills.source_text or src
        parsed.technical_skills.source_section = parsed.technical_skills.source_section or sec or "Skills"
        parsed.technical_skills.confidence = conf
        parsed.technical_skills.verification_status = st  # type: ignore[assignment]
        mappings.append(SourceMappingEntry(
            section_key="technical_skills",
            item_id="technical_skills",
            field_label=f"Technical Skills ({len(all_tech)})",
            parsed_value=all_tech,
            source_text=parsed.technical_skills.source_text,
            source_page=pg,
            source_section=parsed.technical_skills.source_section,
            confidence=conf,
            verification_status=st,  # type: ignore[arg-type]
            confidence_signals=sigs,
            flagged_for_review=conf < 70,
        ))

    if parsed.soft_skills:
        pg, src, sec, conf, st, sigs = _locate_best_source(parsed.soft_skills, pages, content_units)
        mappings.append(SourceMappingEntry(
            section_key="soft_skills",
            item_id="soft_skills",
            field_label=f"Soft Skills ({len(parsed.soft_skills)})",
            parsed_value=parsed.soft_skills,
            source_text=src,
            source_page=pg,
            source_section=sec or "Soft Skills",
            confidence=conf,
            verification_status=st,  # type: ignore[arg-type]
            confidence_signals=sigs,
            flagged_for_review=conf < 70,
        ))

    # I. Certifications
    for idx, cert in enumerate(parsed.certifications):
        snippets = [cert.certification_name, cert.issuing_organization, cert.issue_date, cert.credential_id, cert.credential_url]
        pg, src, sec, conf, st, sigs = _locate_best_source(snippets, pages, content_units, cert.source_page)
        if cert.verification_status == "ambiguous":
            st = "ambiguous"
            conf = min(conf, 60)
        cert.source_page = pg
        cert.source_text = cert.source_text or src
        cert.source_section = cert.source_section or sec or "Certifications"
        cert.confidence = conf
        cert.verification_status = st  # type: ignore[assignment]
        mappings.append(SourceMappingEntry(
            section_key="certifications",
            item_id=cert.id,
            field_label=cert.certification_name or f"Certification #{idx + 1}",
            parsed_value=cert.model_dump(exclude={"source_text", "source_page", "source_section", "confidence", "verification_status"}),
            source_text=cert.source_text,
            source_page=pg,
            source_section=cert.source_section,
            confidence=conf,
            verification_status=st,  # type: ignore[arg-type]
            confidence_signals=sigs,
            flagged_for_review=conf < 70,
        ))

    # J. Additional Information
    add = parsed.additional_information
    add_all = []
    for af in (
        "achievements", "awards", "publications", "research",
        "volunteer_experience", "languages", "hobbies",
        "positions_of_responsibility", "professional_memberships",
        "references", "other_information",
    ):
        for val in getattr(add, af) or []:
            add_all.append((af, val))
    if add_all:
        pg, src, sec, conf, st, sigs = _locate_best_source([v for _, v in add_all[:10]], pages, content_units, add.source_page)
        add.source_page = pg
        add.source_text = add.source_text or src
        add.confidence = conf
        add.verification_status = st  # type: ignore[assignment]
        for idx, (cat, val) in enumerate(add_all):
            pg_i, src_i, sec_i, conf_i, st_i, sigs_i = _locate_best_source([val], pages, content_units, pg)
            mappings.append(SourceMappingEntry(
                section_key="additional_info",
                item_id=f"add_{cat}_{idx}",
                field_label=f"{cat.replace('_', ' ').title()}",
                parsed_value=val,
                source_text=src_i or val,
                source_page=pg_i,
                source_section=sec_i or cat.replace("_", " ").title(),
                confidence=conf_i,
                verification_status=st_i,  # type: ignore[arg-type]
                confidence_signals=sigs_i,
                flagged_for_review=conf_i < 70,
            ))

    # Custom sections
    for cs in parsed.custom_sections:
        snippets = [cs.section_title, *cs.items, cs.raw_text]
        pg, src, sec, conf, st, sigs = _locate_best_source(snippets, pages, content_units, cs.source_page)
        cs.source_page = pg
        cs.source_text = cs.source_text or src
        cs.confidence = conf
        cs.verification_status = st  # type: ignore[assignment]
        mappings.append(SourceMappingEntry(
            section_key="custom_sections",
            item_id=cs.id,
            field_label=cs.section_title,
            parsed_value=cs.items or cs.raw_text,
            source_text=cs.source_text,
            source_page=pg,
            source_section=cs.section_title,
            confidence=conf,
            verification_status=st,  # type: ignore[arg-type]
            confidence_signals=sigs,
            flagged_for_review=conf < 70,
        ))

    # Uncategorized content
    for unc in parsed.uncategorized_content:
        mappings.append(SourceMappingEntry(
            section_key="uncategorized_content",
            item_id=unc.id,
            field_label="Uncategorized Content",
            parsed_value=unc.text,
            source_text=unc.text,
            source_page=unc.source_page or 1,
            source_section=unc.source_section or "Unclassified",
            confidence=unc.confidence or 50,
            verification_status="unclassified",
            confidence_signals=[unc.reason],
            flagged_for_review=True,
        ))

    return mappings


# ── Stage 5 & 6: Complete Content Verification & Coverage Report ──────────────

def _collect_parsed_text_records(parsed: Phase2ParsedResume) -> List[Tuple[str, str]]:
    """Return list of (section_label, flattened_text) for every parsed item."""
    records: List[Tuple[str, str]] = []

    pi = parsed.personal_info
    pi_str = " ".join(
        str(v) for v in (pi.full_name, pi.email, pi.phone, pi.location, pi.headline, pi.linkedin, pi.github, pi.portfolio, *pi.other_links) if v
    )
    if pi_str:
        records.append(("personal_info", pi_str))

    ps = parsed.professional_summary
    ps_str = " ".join(str(v) for v in (ps.career_objective, ps.professional_summary, ps.personal_introduction, ps.career_profile) if v)
    if ps_str:
        records.append(("professional_summary", ps_str))

    for edu in parsed.education:
        records.append(("education", " ".join(
            str(v) for v in (edu.institution, edu.degree, edu.course, edu.specialization, edu.start_date, edu.end_date, edu.graduation_year, edu.cgpa_or_percentage, *edu.relevant_details) if v
        )))

    for exp in parsed.work_experience:
        records.append(("work_experience", " ".join(
            str(v) for v in (exp.company_name, exp.job_title, exp.employment_type, exp.location, exp.start_date, exp.end_date, *exp.responsibilities, *exp.achievements, *exp.technologies_used, *exp.project_contributions) if v
        )))

    for intern in parsed.internships:
        records.append(("internships", " ".join(
            str(v) for v in (intern.organization, intern.internship_title, intern.duration, intern.start_date, intern.end_date, intern.location, intern.description, *intern.responsibilities, *intern.technologies, *intern.achievements) if v
        )))

    for proj in parsed.projects:
        records.append(("projects", " ".join(
            str(v) for v in (proj.project_title, proj.description, proj.project_role, proj.github_url, proj.live_url, proj.start_date, proj.end_date, *proj.technologies_used, *proj.key_features, *proj.achievements) if v
        )))

    tech_list = parsed.technical_skills.all_unique()
    if tech_list:
        records.append(("technical_skills", " ".join(tech_list)))
    if parsed.soft_skills:
        records.append(("soft_skills", " ".join(parsed.soft_skills)))

    for cert in parsed.certifications:
        records.append(("certifications", " ".join(
            str(v) for v in (cert.certification_name, cert.issuing_organization, cert.issue_date, cert.expiry_date, cert.credential_id, cert.credential_url) if v
        )))

    add = parsed.additional_information
    for af in (
        "achievements", "awards", "publications", "research",
        "volunteer_experience", "languages", "hobbies",
        "positions_of_responsibility", "professional_memberships",
        "references", "other_information",
    ):
        vals = getattr(add, af) or []
        if vals:
            records.append((f"additional_info.{af}", " ".join(vals)))

    for cs in parsed.custom_sections:
        records.append((f"custom:{cs.section_title}", " ".join([cs.section_title, *cs.items, cs.raw_text])))

    return records


def build_content_verification_report(
    parsed: Phase2ParsedResume,
    pages: List[ExtractedPage],
    content_units: List[RawContentUnit],
    source_mappings: List[SourceMappingEntry],
    total_words: int,
    user_resolved_ids: Optional[List[str]] = None,
) -> ContentVerificationReport:
    """
    Compare every original extracted unit against structured parsed content
    and produce categorized verification findings + honest item-level coverage %.
    """
    resolved_set = set(user_resolved_ids or [])
    parsed_records = _collect_parsed_text_records(parsed)
    parsed_records_norm = [(lbl, txt, _normalize_for_match(txt), set(_meaningful_tokens(txt))) for lbl, txt in parsed_records]
    full_parsed_norm = " ".join(r[2] for r in parsed_records_norm)

    uncat_texts_norm = {_normalize_for_match(u.text): u for u in parsed.uncategorized_content}

    ambiguous_source_snippets = [
        _normalize_for_match(m.source_text)
        for m in source_mappings
        if m.verification_status in ("ambiguous", "needs_review") and m.source_text
    ]

    meaningful_units = [u for u in content_units if not u.is_heading or u.is_custom_section]
    # Include custom section headings only if not already captured inside custom_sections titles
    custom_titles_norm = {_normalize_for_match(cs.section_title) for cs in parsed.custom_sections}
    filtered_units: List[RawContentUnit] = []
    for u in meaningful_units:
        if u.is_heading and u.is_custom_section:
            if _normalize_for_match(u.text) in custom_titles_norm:
                continue
        filtered_units.append(u)

    seen_unit_norms: Dict[str, int] = {}
    verification_items: List[ContentVerificationItem] = []

    counts = {
        "preserved": 0,
        "reworded": 0,
        "unclassified": 0,
        "missing": 0,
        "ambiguous": 0,
        "unreadable": 0,
        "potentially_duplicated": 0,
    }

    for unit in filtered_units:
        u_norm = _normalize_for_match(unit.text)
        u_tokens = set(_meaningful_tokens(unit.text))
        u_nums = _extract_numeric_tokens(unit.text)

        # User explicitly resolved/confirmed this unit
        if unit.item_id in resolved_set:
            counts["preserved"] += 1
            verification_items.append(ContentVerificationItem(
                item_id=unit.item_id,
                original_text=unit.text,
                page_number=unit.page_number,
                detected_section=unit.detected_section,
                category="preserved",
                matched_section=unit.detected_section,
                matched_value_preview=unit.text[:160],
                similarity_score=1.0,
                reason="Confirmed/resolved by user review.",
                user_action="confirmed",
                resolved=True,
            ))
            continue

        # 1. Unreadable OCR fragment
        if unit.is_unreadable:
            counts["unreadable"] += 1
            verification_items.append(ContentVerificationItem(
                item_id=unit.item_id,
                original_text=unit.text,
                page_number=unit.page_number,
                detected_section=unit.detected_section,
                category="unreadable",
                similarity_score=0.0,
                reason="Flagged during OCR extraction as potentially garbled or low-legibility.",
            ))
            continue

        # 2. Potential duplicate across pages/sections (non-trivial lines >= 22 chars)
        if len(unit.text) >= 22 and u_norm in seen_unit_norms:
            counts["potentially_duplicated"] += 1
            verification_items.append(ContentVerificationItem(
                item_id=unit.item_id,
                original_text=unit.text,
                page_number=unit.page_number,
                detected_section=unit.detected_section,
                category="potentially_duplicated",
                matched_section=unit.detected_section,
                similarity_score=1.0,
                reason=f"Similar text also appeared on Page {seen_unit_norms[u_norm]}. Preserved without auto-deletion.",
            ))
            continue
        if len(unit.text) >= 22 and u_norm:
            seen_unit_norms[u_norm] = unit.page_number

        # 3. Check if explicitly placed in uncategorized_content
        matched_uncat = next(
            (u for norm_k, u in uncat_texts_norm.items() if u_norm and (u_norm in norm_k or norm_k in u_norm)),
            None,
        )
        if matched_uncat and not matched_uncat.resolved:
            counts["unclassified"] += 1
            verification_items.append(ContentVerificationItem(
                item_id=unit.item_id,
                original_text=unit.text,
                page_number=unit.page_number,
                detected_section=unit.detected_section,
                category="unclassified",
                matched_section="uncategorized_content",
                matched_value_preview=matched_uncat.text[:160],
                similarity_score=1.0,
                reason=matched_uncat.reason,
            ))
            continue

        # 4. Compare against all parsed section records
        best_match_sec: Optional[str] = None
        best_match_preview: Optional[str] = None
        best_sim = 0.0

        if u_norm and u_norm in full_parsed_norm:
            best_sim = 1.0
            for lbl, raw_t, norm_t, _ in parsed_records_norm:
                if u_norm in norm_t:
                    best_match_sec = lbl
                    best_match_preview = raw_t[:180]
                    break
        elif u_tokens:
            for lbl, raw_t, norm_t, p_toks in parsed_records_norm:
                if not p_toks:
                    continue
                overlap = len(u_tokens & p_toks) / len(u_tokens)
                if overlap > best_sim:
                    best_sim = overlap
                    best_match_sec = lbl
                    best_match_preview = raw_t[:180]

        nums_ok = all(num.lower() in full_parsed_norm for num in u_nums) if u_nums else True

        is_in_ambiguous_item = any(u_norm and u_norm in amb for amb in ambiguous_source_snippets)

        if best_sim >= 0.78 and nums_ok:
            if is_in_ambiguous_item:
                counts["ambiguous"] += 1
                verification_items.append(ContentVerificationItem(
                    item_id=unit.item_id,
                    original_text=unit.text,
                    page_number=unit.page_number,
                    detected_section=unit.detected_section,
                    category="ambiguous",
                    matched_section=best_match_sec,
                    matched_value_preview=best_match_preview,
                    similarity_score=round(best_sim, 2),
                    reason="Matched parsed section has missing context or lower confidence.",
                ))
            else:
                counts["preserved"] += 1
                verification_items.append(ContentVerificationItem(
                    item_id=unit.item_id,
                    original_text=unit.text,
                    page_number=unit.page_number,
                    detected_section=unit.detected_section,
                    category="preserved",
                    matched_section=best_match_sec,
                    matched_value_preview=best_match_preview,
                    similarity_score=round(best_sim, 2),
                    reason="Accurately preserved in structured resume data.",
                    resolved=True,
                ))
        elif best_sim >= 0.45:
            counts["reworded"] += 1
            verification_items.append(ContentVerificationItem(
                item_id=unit.item_id,
                original_text=unit.text,
                page_number=unit.page_number,
                detected_section=unit.detected_section,
                category="reworded",
                matched_section=best_match_sec,
                matched_value_preview=best_match_preview,
                similarity_score=round(best_sim, 2),
                reason=(
                    "Represented with slight normalization/rewording without altering meaning."
                    if nums_ok
                    else "Represented in structured output, but numeric/date token check needs review."
                ),
            ))
        else:
            counts["missing"] += 1
            verification_items.append(ContentVerificationItem(
                item_id=unit.item_id,
                original_text=unit.text,
                page_number=unit.page_number,
                detected_section=unit.detected_section,
                category="missing",
                matched_section=None,
                matched_value_preview=None,
                similarity_score=round(best_sim, 2),
                reason="Found in extracted original resume but not yet represented in structured fields.",
            ))

    # Build Section Confidence Summaries directly from real source_mapping validation signals
    section_groups: List[Tuple[str, str, List[str], int]] = [
        ("personal_info", "Personal Information", ["personal_info"], 1 if any([
            parsed.personal_info.full_name, parsed.personal_info.email, parsed.personal_info.phone,
            parsed.personal_info.linkedin, parsed.personal_info.github
        ]) else 0),
        ("summary", "Professional Summary", ["professional_summary"], 1 if any([
            parsed.professional_summary.professional_summary, parsed.professional_summary.career_objective,
            parsed.professional_summary.personal_introduction, parsed.professional_summary.career_profile
        ]) else 0),
        ("education", "Education", ["education"], len(parsed.education)),
        ("experience", "Work & Internships", ["work_experience", "internships"], len(parsed.work_experience) + len(parsed.internships)),
        ("projects", "Projects", ["projects"], len(parsed.projects)),
        ("skills", "Skills", ["technical_skills", "soft_skills"], len(parsed.technical_skills.all_unique()) + len(parsed.soft_skills)),
        ("certifications", "Certifications", ["certifications"], len(parsed.certifications)),
        ("additional", "Additional & Custom", ["additional_info", "custom_sections"], (
            sum(len(getattr(parsed.additional_information, f) or []) for f in (
                "achievements", "awards", "publications", "research",
                "volunteer_experience", "languages", "hobbies",
                "positions_of_responsibility", "professional_memberships",
                "references", "other_information",
            )) + len(parsed.custom_sections)
        )),
    ]

    sec_summaries: List[SectionConfidenceSummary] = []
    for sk_key, label, map_keys, item_count in section_groups:
        relevant_maps = [m for m in source_mappings if m.section_key in map_keys]
        if relevant_maps:
            avg_conf = round(sum(m.confidence for m in relevant_maps) / len(relevant_maps))
            low_count = sum(1 for m in relevant_maps if m.confidence < 70 or m.flagged_for_review)
            top_signals = _merge_str_lists_preserve_order(*[m.confidence_signals for m in relevant_maps])[:4]
        else:
            avg_conf = 0
            low_count = 0
            top_signals = ["Not detected in extracted text"] if item_count == 0 else []
        sec_summaries.append(SectionConfidenceSummary(
            section_key=sk_key,
            label=label,
            items_count=item_count,
            confidence_percentage=avg_conf,
            low_confidence_count=low_count,
            signals=top_signals,
        ))

    total_identified = len(filtered_units)
    accounted = counts["preserved"] + counts["reworded"] + counts["unclassified"] + counts["ambiguous"]
    coverage_pct = round((accounted / total_identified) * 100, 1) if total_identified > 0 else 0.0
    strict_pct = round(((counts["preserved"] + counts["reworded"]) / total_identified) * 100, 1) if total_identified > 0 else 0.0

    parsed_item_count = (
        (1 if parsed.personal_info.full_name or parsed.personal_info.email else 0)
        + (1 if parsed.professional_summary.professional_summary or parsed.professional_summary.career_objective else 0)
        + len(parsed.education)
        + len(parsed.work_experience)
        + len(parsed.internships)
        + len(parsed.projects)
        + (1 if parsed.technical_skills.all_unique() else 0)
        + (1 if parsed.soft_skills else 0)
        + len(parsed.certifications)
        + len(parsed.custom_sections)
        + sum(len(getattr(parsed.additional_information, f) or []) for f in (
            "achievements", "awards", "publications", "research",
            "volunteer_experience", "languages", "hobbies",
            "positions_of_responsibility", "professional_memberships",
            "references", "other_information",
        ))
    )

    requires_manual_review = (
        counts["missing"] > 0
        or counts["unclassified"] > 0
        or counts["ambiguous"] > 0
        or counts["unreadable"] > 0
        or counts["potentially_duplicated"] > 0
    )

    return ContentVerificationReport(
        total_original_pages=len(pages),
        total_extracted_words=total_words,
        total_identified_items=total_identified,
        total_successfully_parsed_items=parsed_item_count,
        preserved_count=counts["preserved"],
        reworded_count=counts["reworded"],
        unclassified_count=counts["unclassified"],
        missing_count=counts["missing"],
        ambiguous_count=counts["ambiguous"],
        unreadable_count=counts["unreadable"],
        potentially_duplicated_count=counts["potentially_duplicated"],
        content_coverage_percentage=coverage_pct,
        strict_preserved_percentage=strict_pct,
        requires_manual_review=requires_manual_review,
        section_confidences=sec_summaries,
        items=verification_items,
    )


# ── Bridge to Canonical ResumeData (for Editor & PDF Export after Approval) ──

def _lines_to_html(lines: List[str]) -> str:
    clean = [ln.strip() for ln in lines if ln and ln.strip()]
    if not clean:
        return ""
    if len(clean) == 1:
        return f"<p>{html.escape(clean[0])}</p>"
    return "<ul>" + "".join(f"<li><p>{html.escape(ln)}</p></li>" for ln in clean) + "</ul>"


def phase2_to_canonical_resume_data(
    parsed: Phase2ParsedResume,
    existing_formatting: Optional[Dict[str, Any]] = None,
) -> ResumeData:
    """Convert approved Phase 2 structured JSON into canonical ResumeData for TipTap editor & PDF."""
    pi = parsed.personal_info
    ps = parsed.professional_summary
    summary_parts = [
        ps.professional_summary,
        ps.career_objective,
        ps.personal_introduction,
        ps.career_profile,
    ]
    summary_text = "\n".join(p for p in summary_parts if p and p.strip())

    edu_items = [
        EducationItem(
            id=e.id,
            institution=e.institution or "",
            degree=" • ".join(p for p in [e.degree, e.course] if p),
            field_of_study=e.specialization or "",
            start_date=e.start_date or "",
            end_date=e.end_date or e.graduation_year or "",
            gpa=e.cgpa_or_percentage or "",
            description_html=_lines_to_html(e.relevant_details),
        )
        for e in parsed.education
    ]

    exp_items: List[ExperienceItem] = []
    for w in parsed.work_experience:
        bullets = [*w.responsibilities, *w.achievements, *w.project_contributions]
        if w.technologies_used:
            bullets.append(f"Technologies: {', '.join(w.technologies_used)}")
        exp_items.append(
            ExperienceItem(
                id=w.id,
                company=w.company_name or "",
                role=" • ".join(p for p in [w.job_title, w.employment_type] if p),
                location=w.location or "",
                start_date=w.start_date or "",
                end_date=w.end_date or "",
                current=w.current,
                description_html=_lines_to_html(bullets),
            )
        )
    for intern in parsed.internships:
        bullets = []
        if intern.description:
            bullets.append(intern.description)
        bullets.extend(intern.responsibilities)
        bullets.extend(intern.achievements)
        if intern.technologies:
            bullets.append(f"Technologies: {', '.join(intern.technologies)}")
        exp_items.append(
            ExperienceItem(
                id=intern.id,
                company=intern.organization or "",
                role=f"{intern.internship_title or 'Intern'} (Internship)",
                location=intern.location or "",
                start_date=intern.start_date or "",
                end_date=intern.end_date or intern.duration or "",
                current=False,
                description_html=_lines_to_html(bullets),
            )
        )

    proj_items = []
    for p in parsed.projects:
        bullets = []
        if p.description:
            bullets.append(p.description)
        bullets.extend(p.key_features)
        bullets.extend(p.achievements)
        proj_items.append(
            ProjectItem(
                id=p.id,
                name=p.project_title or "Untitled Project",
                role=p.project_role or "",
                tech_stack=p.technologies_used,
                link=p.github_url or p.live_url or "",
                start_date=p.start_date or "",
                end_date=p.end_date or "",
                description_html=_lines_to_html(bullets),
            )
        )

    ts = parsed.technical_skills
    frameworks = _merge_str_lists_preserve_order(ts.frameworks, ts.libraries)
    tools = _merge_str_lists_preserve_order(ts.developer_tools, ts.cloud_technologies, ts.ai_ml_technologies, ts.other_technical_skills)
    tech_skills = TechnicalSkills(
        languages=ts.programming_languages,
        frameworks=frameworks,
        tools=tools,
        databases=ts.databases,
        soft_skills=parsed.soft_skills,
        all_skills=_merge_str_lists_preserve_order(ts.all_unique(), parsed.soft_skills),
    )

    cert_items = [
        CertificationItem(
            id=c.id,
            name=c.certification_name or "",
            issuer=c.issuing_organization or "",
            issue_date=c.issue_date or "",
            credential_url=c.credential_url or "",
        )
        for c in parsed.certifications
    ]

    add = parsed.additional_information
    ach_items = [AchievementItem(title=t) for t in [*add.achievements, *add.awards]]

    custom_sections: List[CustomSection] = [
        CustomSection(
            id=cs.id,
            title=cs.section_title,
            content_html=_lines_to_html(cs.items or ([cs.raw_text] if cs.raw_text else [])),
        )
        for cs in parsed.custom_sections
    ]

    for field_name, heading in (
        ("publications", "Publications"),
        ("research", "Research"),
        ("volunteer_experience", "Volunteer Experience"),
        ("positions_of_responsibility", "Positions of Responsibility"),
        ("languages", "Languages"),
        ("hobbies", "Hobbies & Interests"),
        ("professional_memberships", "Professional Memberships"),
        ("references", "References"),
        ("other_information", "Additional Information"),
    ):
        vals = getattr(add, field_name) or []
        if vals:
            custom_sections.append(CustomSection(title=heading, content_html=_lines_to_html(vals)))

    if parsed.uncategorized_content:
        custom_sections.append(
            CustomSection(
                title="Preserved Additional Notes",
                content_html=_lines_to_html([u.text for u in parsed.uncategorized_content]),
            )
        )

    fmt = FormattingConfig.model_validate(existing_formatting) if existing_formatting else FormattingConfig()

    return ResumeData(
        personal_info=PersonalInfo(
            full_name=pi.full_name or "",
            email=pi.email or "",
            phone=pi.phone or "",
            location=pi.location or "",
            headline=pi.headline or "",
            linkedin=pi.linkedin or "",
            github=pi.github or "",
            portfolio=pi.portfolio or "",
        ),
        summary_html=_lines_to_html([summary_text]) if summary_text else "",
        education=edu_items,
        experience=exp_items,
        projects=proj_items,
        technical_skills=tech_skills,
        certifications=cert_items,
        achievements=ach_items,
        custom_sections=custom_sections,
        formatting=fmt,
    )


# ── User Resolutions & Re-Verification ────────────────────────────────────────

def apply_resolutions_to_parsed(
    parsed: Phase2ParsedResume,
    resolutions: List[Phase2ContentResolutionAction],
    verification_report: Optional[ContentVerificationReport],
    user_resolved_ids: List[str],
) -> Tuple[Phase2ParsedResume, List[str]]:
    """
    Apply missing/unclassified/ambiguous resolutions from Screen 5 to `parsed`
    and update `user_resolved_ids` without touching Phase 1 original content.
    """
    updated = parsed.model_copy(deep=True)
    resolved_ids = list(user_resolved_ids)
    report_items_by_id = {
        it.item_id: it for it in (verification_report.items if verification_report else [])
    }

    for act in resolutions:
        src_item = report_items_by_id.get(act.item_id)
        unc_item = next((u for u in updated.uncategorized_content if u.id == act.item_id), None)

        text_val = (act.edited_text or (src_item.original_text if src_item else "") or (unc_item.text if unc_item else "")).strip()
        page_num = (src_item.page_number if src_item else (unc_item.source_page if unc_item else 1)) or 1

        if act.action == "assign_section" and text_val:
            sec = (act.target_section or "additional_info").strip().lower()
            if sec == "summary":
                curr = updated.professional_summary.professional_summary or ""
                updated.professional_summary.professional_summary = f"{curr}\n{text_val}".strip() if curr else text_val
            elif sec == "work_experience":
                updated.work_experience.append(Phase2WorkExperienceItem(
                    responsibilities=[text_val], source_page=page_num, source_text=text_val,
                    source_section="User Assigned", confidence=95, verification_status="verified",
                ))
            elif sec == "internships":
                updated.internships.append(Phase2InternshipItem(
                    description=text_val, source_page=page_num, source_text=text_val,
                    source_section="User Assigned", confidence=95, verification_status="verified",
                ))
            elif sec == "projects":
                updated.projects.append(Phase2ProjectItem(
                    description=text_val, source_page=page_num, source_text=text_val,
                    source_section="User Assigned", confidence=95, verification_status="verified",
                ))
            elif sec == "education":
                updated.education.append(Phase2EducationItem(
                    relevant_details=[text_val], source_page=page_num, source_text=text_val,
                    source_section="User Assigned", confidence=95, verification_status="verified",
                ))
            elif sec == "technical_skills":
                tokens = [t.strip() for t in re.split(r"[,|;•]+", text_val) if t.strip()]
                updated.technical_skills.other_technical_skills = _merge_str_lists_preserve_order(
                    updated.technical_skills.other_technical_skills, tokens
                )
            elif sec == "soft_skills":
                tokens = [t.strip() for t in re.split(r"[,|;•]+", text_val) if t.strip()]
                updated.soft_skills = _merge_str_lists_preserve_order(updated.soft_skills, tokens)
            elif sec == "certifications":
                updated.certifications.append(Phase2CertificationItem(
                    certification_name=text_val, source_page=page_num, source_text=text_val,
                    source_section="User Assigned", confidence=95, verification_status="verified",
                ))
            else:
                updated.additional_information.other_information.append(text_val)

            if unc_item:
                unc_item.assigned_section = sec
                unc_item.resolved = True
                unc_item.verification_status = "verified"

        elif act.action == "keep_custom_section" and text_val:
            sec_title = (act.custom_section_title or (src_item.detected_section if src_item else "") or "Custom Section").strip()
            existing_cs = next(
                (cs for cs in updated.custom_sections if cs.section_title.lower() == sec_title.lower()),
                None,
            )
            if existing_cs:
                existing_cs.items.append(text_val)
                existing_cs.source_text = f"{existing_cs.source_text}\n{text_val}".strip()
            else:
                updated.custom_sections.append(Phase2CustomSection(
                    section_title=sec_title,
                    items=[text_val],
                    raw_text=text_val,
                    source_page=page_num,
                    source_text=text_val,
                    confidence=95,
                    verification_status="verified",
                ))
            if unc_item:
                unc_item.assigned_section = f"custom:{sec_title}"
                unc_item.resolved = True

        elif act.action == "confirm_information":
            if unc_item:
                unc_item.resolved = True
                unc_item.verification_status = "verified"

        if act.item_id not in resolved_ids:
            resolved_ids.append(act.item_id)

    return updated, resolved_ids


# ── Main Async Orchestrator ───────────────────────────────────────────────────

StageCallback = Callable[[str, List[Phase2StageInfo], Dict[str, Any]], Awaitable[None]]


async def run_phase2_parsing_pipeline(
    pages: List[ExtractedPage],
    original_text: str,
    total_words: int,
    gateway: Optional[AIGateway] = None,
    stage_callback: Optional[StageCallback] = None,
    user_resolved_ids: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Execute the complete Phase 2 pipeline with real stage updates:
      1. Reading extracted content & normalization
      2. Identifying resume sections (standard & custom)
      3. Chunked AI Resume Parsing via Gemini -> Groq -> OpenRouter (+ JSON retry)
      4. Anti-fabrication check & Source-to-Output Content Mapping
      5. Content Verification & Missing Content Detection
      6. Preparing Review Payload
    """
    gw = gateway or ai_gateway
    stages = build_initial_phase2_stages()

    async def _emit(phase_status: str, extra: Optional[Dict[str, Any]] = None) -> None:
        if stage_callback:
            await stage_callback(phase_status, [s.model_copy() for s in stages], extra or {})

    def _set_stage(key: str, st: str, detail: str = "") -> None:
        now_iso = datetime.now(timezone.utc).isoformat()
        for s in stages:
            if s.key == key:
                s.status = st  # type: ignore[assignment]
                if detail:
                    s.detail = detail
                if st in ("completed", "failed"):
                    s.timestamp = now_iso
                break

    # ── Stage 1: Reading extracted content ──
    _set_stage("reading_extracted_content", "in_progress", "Loading extracted pages and links from Phase 1.")
    await _emit("parsing")

    effective_pages, content_units, detected_sections = normalize_and_segment_pages(pages, original_text)
    if not effective_pages or not any(p.text.strip() for p in effective_pages):
        _set_stage("reading_extracted_content", "failed", "No extracted text found in Phase 1 record.")
        await _emit("failed", {"phase2_error": "No extracted text available to parse."})
        raise ValueError("No extracted text available to parse.")

    _set_stage(
        "reading_extracted_content",
        "completed",
        f"Loaded {len(effective_pages)} page(s) and {len(content_units)} content units.",
    )

    # ── Stage 2: Identifying resume sections ──
    _set_stage("identifying_sections", "in_progress", "Detecting standard and custom resume headings.")
    chunks = build_resume_chunks(effective_pages)
    sec_preview = ", ".join(detected_sections[:6]) if detected_sections else "General / Unstructured"
    _set_stage(
        "identifying_sections",
        "completed",
        f"Identified {len(detected_sections)} section(s) ({sec_preview}) across {len(chunks)} chunk(s).",
    )

    # ── Stage 3: Extracting structured information (AI Gateway with Retry) ──
    _set_stage(
        "extracting_structured_info",
        "in_progress",
        f"Parsing {len(chunks)} resume chunk(s) via AI Gateway (Gemini → Groq → OpenRouter).",
    )
    await _emit("parsing", {"phase2_chunk_count": len(chunks), "phase2_chunks_processed": 0})

    chunk_results: List[Phase2ParsedResume] = []
    providers_used: List[str] = []
    attempts_log: List[Dict[str, str]] = []

    for c_idx, chunk_text in enumerate(chunks, start=1):
        prompt = (
            f"CHUNK {c_idx} OF {len(chunks)}.\n"
            f"DETECTED HEADINGS IN DOCUMENT: {', '.join(detected_sections) or 'None explicitly labeled'}\n\n"
            f"EXTRACTED RESUME TEXT:\n{chunk_text}"
        )

        parsed_chunk: Optional[Phase2ParsedResume] = None
        last_err: Optional[Exception] = None

        # Retry invalid JSON / schema validation cleanly up to 2 attempts per chunk
        for attempt_num in range(1, 3):
            try:
                effective_prompt = prompt
                if attempt_num == 2 and last_err is not None:
                    effective_prompt += f"\n\nPREVIOUS OUTPUT INVALID ({last_err}). Return strictly valid JSON matching the exact schema."
                raw_json, ai_res = await gw.generate_json(
                    system_prompt=_PHASE2_SYSTEM_PROMPT,
                    user_prompt=effective_prompt,
                )
                parsed_chunk = _coerce_chunk_json(raw_json)
                providers_used.append(f"{ai_res.provider}:{ai_res.model}")
                attempts_log.extend(ai_res.attempts)
                break
            except AIGatewayUnavailableError as exc:
                _set_stage("extracting_structured_info", "failed", str(exc))
                await _emit("failed", {
                    "phase2_error": str(exc),
                    "phase2_provider_attempts": exc.attempts,
                })
                raise
            except Exception as exc:
                last_err = exc
                logger.warning("Chunk %d attempt %d validation failed: %s", c_idx, attempt_num, exc)

        if parsed_chunk is None:
            err_msg = f"AI returned invalid structured JSON on chunk {c_idx}/{len(chunks)}: {last_err}"
            _set_stage("extracting_structured_info", "failed", err_msg)
            await _emit("failed", {"phase2_error": err_msg})
            raise ValueError(err_msg)

        chunk_results.append(parsed_chunk)
        await _emit("parsing", {
            "phase2_chunk_count": len(chunks),
            "phase2_chunks_processed": c_idx,
        })

    merged_parsed = merge_phase2_chunks(chunk_results)
    guard_notes = enforce_anti_fabrication(merged_parsed, original_text)
    provider_label = ", ".join(dict.fromkeys(providers_used))
    _set_stage(
        "extracting_structured_info",
        "completed",
        f"Processed {len(chunks)} chunk(s) via {provider_label}."
        + (f" Anti-fabrication adjusted {len(guard_notes)} field(s)." if guard_notes else ""),
    )

    # ── Stage 4: Mapping original content ──
    _set_stage("mapping_original_content", "in_progress", "Mapping parsed fields back to source pages and verbatim text.")
    await _emit("verifying", {"phase2_provider_used": provider_label})

    source_mappings = build_source_mappings(merged_parsed, effective_pages, content_units)
    _set_stage(
        "mapping_original_content",
        "completed",
        f"Mapped {len(source_mappings)} structured records across {len(effective_pages)} page(s).",
    )

    # ── Stage 5: Verifying content completeness ──
    _set_stage("verifying_completeness", "in_progress", "Comparing extracted content against structured output.")
    verification_report = build_content_verification_report(
        parsed=merged_parsed,
        pages=effective_pages,
        content_units=content_units,
        source_mappings=source_mappings,
        total_words=total_words or len(re.findall(r"\S+", original_text or "")),
        user_resolved_ids=user_resolved_ids,
    )
    _set_stage(
        "verifying_completeness",
        "completed",
        (
            f"Verified {verification_report.total_identified_items} content items: "
            f"{verification_report.preserved_count} preserved, "
            f"{verification_report.reworded_count} reworded, "
            f"{verification_report.missing_count} missing, "
            f"{verification_report.unclassified_count} unclassified."
        ),
    )

    # ── Stage 6: Preparing review ──
    _set_stage("preparing_review", "completed", "Structured resume & verification report ready for explicit user review.")
    await _emit("review_required")

    return {
        "parsed_data": merged_parsed,
        "source_mapping": source_mappings,
        "verification_report": verification_report,
        "stages": stages,
        "provider_used": provider_label,
        "provider_attempts": attempts_log,
        "chunk_count": len(chunks),
        "chunks_processed": len(chunks),
        "guard_notes": guard_notes,
    }
