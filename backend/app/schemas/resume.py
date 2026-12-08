"""
app/schemas/resume.py
---------------------
Canonical Pydantic v2 schemas for the Bimba AI Resume Platform.
Covers:
  - Canonical ResumeData structure (shared across creation, parsing, editing, ATS, and PDF export)
  - Upload & Extraction staging / confirmation payloads
  - Python-based ATS Analysis response schemas
  - AI Resume Assistant request/response (before/after comparison)
  - Skill Gap & Job Matching pipeline schemas
"""
from __future__ import annotations

import uuid
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


def _new_id() -> str:
    return uuid.uuid4().hex[:12]


DEFAULT_SECTION_ORDER = [
    "summary",
    "experience",
    "projects",
    "technical_skills",
    "education",
    "certifications",
    "achievements",
]


# ── Canonical ResumeData Sub-Models ────────────────────────────────────────────

class PersonalInfo(BaseModel):
    full_name: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    headline: str = ""
    linkedin: str = ""
    github: str = ""
    portfolio: str = ""


class EducationItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    institution: str = ""
    degree: str = ""
    field_of_study: str = ""
    start_date: str = ""
    end_date: str = ""
    gpa: str = ""
    description_html: str = ""


class ExperienceItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    company: str = ""
    role: str = ""
    location: str = ""
    start_date: str = ""
    end_date: str = ""
    current: bool = False
    description_html: str = ""


class ProjectItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    name: str = ""
    role: str = ""
    tech_stack: List[str] = Field(default_factory=list)
    link: str = ""
    start_date: str = ""
    end_date: str = ""
    description_html: str = ""

    @field_validator("tech_stack", mode="before")
    @classmethod
    def _coerce_tech_stack(cls, v: Any) -> List[str]:
        if v is None:
            return []
        if isinstance(v, str):
            return [s.strip() for s in v.split(",") if s.strip()]
        return [str(s).strip() for s in v if str(s).strip()]


class CertificationItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    name: str = ""
    issuer: str = ""
    issue_date: str = ""
    credential_url: str = ""


class AchievementItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    title: str = ""
    issuer: str = ""
    date: str = ""
    description_html: str = ""


class TechnicalSkills(BaseModel):
    languages: List[str] = Field(default_factory=list)
    frameworks: List[str] = Field(default_factory=list)
    tools: List[str] = Field(default_factory=list)
    databases: List[str] = Field(default_factory=list)
    soft_skills: List[str] = Field(default_factory=list)
    all_skills: List[str] = Field(default_factory=list)

    def flattened_unique(self) -> List[str]:
        seen: set[str] = set()
        result: List[str] = []
        for group in (
            self.languages,
            self.frameworks,
            self.tools,
            self.databases,
            self.soft_skills,
            self.all_skills,
        ):
            for item in group:
                cleaned = item.strip()
                key = cleaned.lower()
                if cleaned and key not in seen:
                    seen.add(key)
                    result.append(cleaned)
        return result


class CustomSection(BaseModel):
    id: str = Field(default_factory=_new_id)
    title: str = ""
    content_html: str = ""


class FormattingConfig(BaseModel):
    template_id: str = "technical-developer"
    page_size: Literal["A4"] = "A4"
    margin_size: Literal["narrow", "standard", "wide"] = "standard"
    header_spacing: Literal["compact", "normal", "spacious"] = "normal"
    footer_spacing: Literal["compact", "normal", "spacious"] = "normal"
    font_family: Literal["inter", "georgia", "merriweather", "roboto", "mono"] = "inter"
    font_size: Literal["compact", "standard", "relaxed"] = "standard"
    heading_size: Literal["compact", "standard", "large"] = "standard"
    line_spacing: Literal["compact", "normal", "relaxed"] = "normal"
    text_alignment: Literal["left", "justify"] = "left"
    accent_color: str = "#EA580C"
    heading_style: Literal["uppercase", "titlecase", "accent-bar"] = "uppercase"
    divider_style: Literal["line", "thick", "subtle", "none"] = "line"
    bullet_style: Literal["disc", "square", "hyphen", "chevron"] = "disc"
    header_design: Literal["centered", "left", "split"] = "left"
    section_spacing: Literal["tight", "normal", "spacious"] = "normal"
    hidden_sections: List[str] = Field(default_factory=list)
    show_page_numbers: bool = True


class ResumeData(BaseModel):
    personal_info: PersonalInfo = Field(default_factory=PersonalInfo)
    summary_html: str = ""
    education: List[EducationItem] = Field(default_factory=list)
    experience: List[ExperienceItem] = Field(default_factory=list)
    projects: List[ProjectItem] = Field(default_factory=list)
    technical_skills: TechnicalSkills = Field(default_factory=TechnicalSkills)
    certifications: List[CertificationItem] = Field(default_factory=list)
    achievements: List[AchievementItem] = Field(default_factory=list)
    custom_sections: List[CustomSection] = Field(default_factory=list)
    section_order: List[str] = Field(default_factory=lambda: list(DEFAULT_SECTION_ORDER))
    formatting: FormattingConfig = Field(default_factory=FormattingConfig)


# ── Legacy Compatibility Helper ────────────────────────────────────────────────

def legacy_sections_to_resume_data(sections: Dict[str, Any]) -> ResumeData:
    """
    Convert legacy `sections` dict (from earlier Bimba schema) into canonical `ResumeData`
    without losing any existing MongoDB user data.
    """
    if not sections:
        return ResumeData()

    # If already canonical shape
    if "personal_info" in sections or "technical_skills" in sections:
        return ResumeData.model_validate(sections)

    contact = sections.get("contact") or {}
    personal = PersonalInfo(
        full_name=str(contact.get("name") or contact.get("full_name") or ""),
        email=str(contact.get("email") or ""),
        phone=str(contact.get("phone") or ""),
        location=str(contact.get("location") or ""),
        headline=str(contact.get("headline") or ""),
        linkedin=str(contact.get("linkedin") or ""),
        github=str(contact.get("github") or ""),
        portfolio=str(contact.get("portfolio") or ""),
    )

    raw_summary = str(sections.get("summary") or "").strip()
    summary_html = f"<p>{raw_summary}</p>" if raw_summary and not raw_summary.startswith("<") else raw_summary

    experience = []
    for item in sections.get("experience") or []:
        if isinstance(item, dict):
            desc = str(item.get("description") or item.get("description_html") or "")
            if desc and not desc.startswith("<"):
                desc = f"<p>{desc}</p>"
            experience.append(ExperienceItem(
                company=str(item.get("company") or ""),
                role=str(item.get("role") or item.get("title") or ""),
                location=str(item.get("location") or ""),
                start_date=str(item.get("start_date") or ""),
                end_date=str(item.get("end_date") or ""),
                current=bool(item.get("current", False)),
                description_html=desc,
            ))

    education = []
    for item in sections.get("education") or []:
        if isinstance(item, dict):
            education.append(EducationItem(
                institution=str(item.get("institution") or item.get("school") or ""),
                degree=str(item.get("degree") or ""),
                field_of_study=str(item.get("field_of_study") or item.get("major") or ""),
                start_date=str(item.get("start_date") or ""),
                end_date=str(item.get("end_date") or item.get("year") or ""),
                gpa=str(item.get("gpa") or ""),
            ))

    projects = []
    for item in sections.get("projects") or []:
        if isinstance(item, dict):
            desc = str(item.get("description") or item.get("description_html") or "")
            if desc and not desc.startswith("<"):
                desc = f"<p>{desc}</p>"
            projects.append(ProjectItem(
                name=str(item.get("name") or item.get("title") or ""),
                tech_stack=item.get("tech_stack") or item.get("technologies") or [],
                link=str(item.get("link") or item.get("url") or ""),
                description_html=desc,
            ))

    certifications = []
    for item in sections.get("certifications") or []:
        if isinstance(item, dict):
            certifications.append(CertificationItem(
                name=str(item.get("name") or item.get("title") or ""),
                issuer=str(item.get("issuer") or item.get("organization") or ""),
                issue_date=str(item.get("date") or item.get("issue_date") or ""),
                credential_url=str(item.get("url") or item.get("credential_url") or ""),
            ))

    skills_list = [str(s).strip() for s in (sections.get("skills") or []) if str(s).strip()]

    return ResumeData(
        personal_info=personal,
        summary_html=summary_html,
        experience=experience,
        education=education,
        projects=projects,
        technical_skills=TechnicalSkills(all_skills=skills_list),
        certifications=certifications,
    )


# ── Resume CRUD Payloads ───────────────────────────────────────────────────────

class ResumeCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    target_role: str = Field(default="", max_length=200)
    resume_data: Optional[ResumeData] = None
    sections: Optional[Dict[str, Any]] = None  # backward compat
    is_default: bool = False


class ResumeUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    target_role: Optional[str] = Field(None, max_length=200)
    edited_resume: Optional[ResumeData] = None
    sections: Optional[Dict[str, Any]] = None  # backward compat
    version: Optional[str] = Field(None, max_length=32)


class OriginalResumeMetadata(BaseModel):
    source_type: Literal["created", "uploaded", "duplicated"] = "created"
    filename: Optional[str] = None
    content_type: Optional[str] = None
    file_size_bytes: Optional[int] = None
    uploaded_at: Optional[str] = None
    cloudinary_url: Optional[str] = None
    cloudinary_public_id: Optional[str] = None
    snapshot_data: Optional[Dict[str, Any]] = None


class ExtractedPage(BaseModel):
    page_number: int
    text: str = ""
    char_count: int = 0
    word_count: int = 0
    ocr_used: bool = False
    links: List[str] = Field(default_factory=list)


class PipelineStepStatus(BaseModel):
    status: Literal["completed", "fallback", "skipped", "failed", "pending"]
    detail: str = ""
    timestamp: Optional[str] = None


class Phase1ExtractResponse(BaseModel):
    suggested_title: str
    file_format: str
    original_resume: OriginalResumeMetadata
    original_text: str
    pages: List[ExtractedPage] = Field(default_factory=list)
    page_count: int = 1
    total_chars: int = 0
    total_words: int = 0
    ocr_pages_count: int = 0
    extraction_method: str = ""
    content_hash: str
    warnings: List[str] = Field(default_factory=list)
    processing_steps: Dict[str, PipelineStepStatus] = Field(default_factory=dict)
    duplicate_existing_id: Optional[str] = None


class Phase1ConfirmRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    original_resume: OriginalResumeMetadata
    original_text: str
    pages: List[ExtractedPage] = Field(default_factory=list)
    page_count: int = 1
    total_chars: int = 0
    total_words: int = 0
    ocr_pages_count: int = 0
    extraction_method: str = ""
    content_hash: str
    processing_steps: Dict[str, PipelineStepStatus] = Field(default_factory=dict)
    is_default: bool = False


class ResumeResponse(BaseModel):
    id: str
    user_id: str
    title: str
    target_role: str = ""
    version: str = "v1.0"
    is_default: bool = False
    source_type: Literal["created", "uploaded", "duplicated"] = "created"
    processing_status: str = "completed"
    processing_steps: Dict[str, PipelineStepStatus] = Field(default_factory=dict)
    content_hash: str = ""
    original_resume: Dict[str, Any] = Field(default_factory=dict)
    original_text: str = ""
    pages: List[ExtractedPage] = Field(default_factory=list)
    page_count: int = 1
    total_chars: int = 0
    total_words: int = 0
    ocr_pages_count: int = 0
    extraction_method: str = ""
    structured_resume_data: Optional[ResumeData] = None
    edited_resume: ResumeData
    latest_ats_score: Optional[int] = None
    # Phase 2 fields (populated once Phase 2 runs, safe defaults for existing resumes)
    phase2_status: str = "pending"
    phase2_approved: bool = False
    phase2_approved_at: Optional[str] = None
    phase2_provider_used: Optional[str] = None
    phase2_stages: List["Phase2StageInfo"] = Field(default_factory=list)
    phase2_parsed_data: Optional["Phase2ParsedResume"] = None
    phase2_initial_parsed_data: Optional["Phase2ParsedResume"] = None
    phase2_source_mapping: List["SourceMappingEntry"] = Field(default_factory=list)
    phase2_verification_report: Optional["ContentVerificationReport"] = None
    phase3_section_reviews: Dict[str, str] = Field(default_factory=dict)
    version_history: List["ResumeVersionSnapshot"] = Field(default_factory=list)
    ai_modification_history: List["AIModificationRecord"] = Field(default_factory=list)
    phase2_error: Optional[str] = None
    created_at: str
    updated_at: str

    model_config = {"from_attributes": True}


# ── Upload Staging & Confirmation Payloads ─────────────────────────────────────

class UploadParsePreviewResponse(BaseModel):
    suggested_title: str
    target_role: str = ""
    original_resume: OriginalResumeMetadata
    original_text: str
    structured_resume_data: ResumeData
    content_hash: str
    ai_provider_used: Optional[str] = None
    ai_fallback_used: bool = False
    warnings: List[str] = Field(default_factory=list)
    processing_steps: Dict[str, PipelineStepStatus] = Field(default_factory=dict)
    duplicate_existing_id: Optional[str] = None


class UploadConfirmRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    target_role: str = Field(default="", max_length=200)
    original_resume: OriginalResumeMetadata
    original_text: str
    structured_resume_data: ResumeData
    edited_resume: ResumeData
    content_hash: str
    processing_steps: Dict[str, PipelineStepStatus] = Field(default_factory=dict)
    is_default: bool = False
    run_ats_and_matching: bool = True


# ── ATS Analysis Schemas ───────────────────────────────────────────────────────

class ATSAnalyzeRequest(BaseModel):
    target_role: Optional[str] = None
    job_description: Optional[str] = None


class FormattingIssue(BaseModel):
    severity: Literal["high", "medium", "low"]
    issue: str
    recommendation: str


class ATSSuggestion(BaseModel):
    section: str
    priority: Literal["high", "medium", "low"]
    issue: str
    action: str


class ATSCategoryDetail(BaseModel):
    key: str
    label: str
    score: int
    max_score: int
    reasons_for_lost_points: List[str] = Field(default_factory=list)
    how_to_improve: List[str] = Field(default_factory=list)


class ATSAnalysisResponse(BaseModel):
    id: Optional[str] = None
    resume_id: str
    user_id: str
    overall_score: int
    breakdown: Dict[str, int]  # resume_structure, relevant_skills, keyword_coverage, content_quality, experience_project_quality, formatting_compatibility
    category_details: List[ATSCategoryDetail] = Field(default_factory=list)
    fresher_evaluated: bool = False
    repeated_phrases: List[str] = Field(default_factory=list)
    weak_verbs_found: List[str] = Field(default_factory=list)
    matched_keywords: List[str] = Field(default_factory=list)
    missing_keywords: List[str] = Field(default_factory=list)
    skills_analysis: Dict[str, List[str]] = Field(default_factory=dict)
    formatting_issues: List[FormattingIssue] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    improvement_suggestions: List[ATSSuggestion] = Field(default_factory=list)
    target_role_used: str = ""
    metrics: Dict[str, Any] = Field(default_factory=dict)
    created_at: str


# ── AI Resume Assistant Schemas ────────────────────────────────────────────────

AIAssistActionType = Literal[
    "improve_writing",
    "make_professional",
    "improve_bullets",
    "simplify_content",
    "improve_summary",
    "improve_project",
    "improve_experience",
    "action_verbs",
    "grammar_correction",
    "conciseness",
    "custom",
]


class AIAssistRequest(BaseModel):
    section_type: Literal[
        "summary",
        "objective",
        "experience",
        "internships",
        "projects",
        "education",
        "achievements",
        "skills",
        "certifications",
        "custom",
    ]
    item_id: Optional[str] = None
    action_type: AIAssistActionType = "custom"
    content: str = Field(..., min_length=3, max_length=100000)
    instruction: str = Field(
        default="Improve clarity, strong action verbs, and ATS keyword density without inventing facts or metrics.",
        max_length=2000,
    )
    target_role: Optional[str] = None


class AIAssistResponse(BaseModel):
    section_type: str
    item_id: Optional[str] = None
    action_type: str = "custom"
    original_content: str
    suggested_content: str
    rationale: str
    provider_used: str
    requires_user_input: bool = False
    safety_warnings: List[str] = Field(default_factory=list)
    preserved_facts_notice: str = (
        "Review carefully before accepting. Only verified details from your input were retained."
    )


class ResumeVersionSnapshot(BaseModel):
    version_id: str = Field(default_factory=_new_id)
    version: str
    title: str
    target_role: str = ""
    edited_resume: ResumeData
    note: str = "Saved edit snapshot"
    created_at: str


class AIModificationRecord(BaseModel):
    modification_id: str = Field(default_factory=_new_id)
    section_type: str
    item_id: Optional[str] = None
    action_type: str = "custom"
    original_value: str
    suggested_value: str
    accepted_value: Optional[str] = None
    modification_source: str = ""
    approval_status: Literal["accepted", "edited_manually", "rejected"]
    timestamp: str


class AIDecisionRequest(BaseModel):
    section_type: str
    item_id: Optional[str] = None
    action_type: str = "custom"
    original_value: str
    suggested_value: str
    accepted_value: Optional[str] = None
    modification_source: str = ""
    approval_status: Literal["accepted", "edited_manually", "rejected"]


# ── Skill Gap & Job Matching Pipeline Schemas ──────────────────────────────────

class MatchedJobItem(BaseModel):
    job_id: str
    title: str
    company_name: str = ""
    location: str = ""
    match_percentage: int
    matched_skills: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    source: str = "mongodb_jobs"


class SkillGapResult(BaseModel):
    target_role: str = ""
    current_skills: List[str] = Field(default_factory=list)
    target_skills: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    coverage_percentage: int = 0
    note: str = ""


class PipelineSummaryResponse(BaseModel):
    resume_id: str
    ats_analysis: Optional[ATSAnalysisResponse] = None
    skill_gap: SkillGapResult
    matched_jobs: List[MatchedJobItem] = Field(default_factory=list)
    processing_steps: Dict[str, PipelineStepStatus] = Field(default_factory=dict)


# ── Phase 2: AI Parsing, Source Mapping & Content Verification Schemas ─────────

VerificationCategory = Literal[
    "preserved",
    "reworded",
    "unclassified",
    "missing",
    "ambiguous",
    "unreadable",
    "potentially_duplicated",
]

FieldVerificationStatus = Literal[
    "verified",
    "reworded",
    "needs_review",
    "ambiguous",
    "unclassified",
]


class SourceMappingEntry(BaseModel):
    mapping_id: str = Field(default_factory=_new_id)
    section_key: str
    item_id: str = ""
    field_label: str = ""
    parsed_value: Any = None
    source_text: str = ""
    source_page: Optional[int] = None
    source_section: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"
    confidence_signals: List[str] = Field(default_factory=list)
    flagged_for_review: bool = False


class Phase2PersonalInfo(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    headline: Optional[str] = None
    linkedin: Optional[str] = None
    github: Optional[str] = None
    portfolio: Optional[str] = None
    other_links: List[str] = Field(default_factory=list)
    source_page: Optional[int] = None
    source_text: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"


class Phase2ProfessionalSummary(BaseModel):
    career_objective: Optional[str] = None
    professional_summary: Optional[str] = None
    personal_introduction: Optional[str] = None
    career_profile: Optional[str] = None
    source_page: Optional[int] = None
    source_text: str = ""
    source_section: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"


class Phase2EducationItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    institution: Optional[str] = None
    degree: Optional[str] = None
    course: Optional[str] = None
    specialization: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    graduation_year: Optional[str] = None
    cgpa_or_percentage: Optional[str] = None
    relevant_details: List[str] = Field(default_factory=list)
    source_page: Optional[int] = None
    source_text: str = ""
    source_section: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"


class Phase2WorkExperienceItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    company_name: Optional[str] = None
    job_title: Optional[str] = None
    employment_type: Optional[str] = None
    location: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    current: bool = False
    responsibilities: List[str] = Field(default_factory=list)
    achievements: List[str] = Field(default_factory=list)
    technologies_used: List[str] = Field(default_factory=list)
    project_contributions: List[str] = Field(default_factory=list)
    source_page: Optional[int] = None
    source_text: str = ""
    source_section: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"


class Phase2InternshipItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    organization: Optional[str] = None
    internship_title: Optional[str] = None
    duration: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    location: Optional[str] = None
    responsibilities: List[str] = Field(default_factory=list)
    technologies: List[str] = Field(default_factory=list)
    achievements: List[str] = Field(default_factory=list)
    description: Optional[str] = None
    source_page: Optional[int] = None
    source_text: str = ""
    source_section: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"


class Phase2ProjectItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    project_title: Optional[str] = None
    description: Optional[str] = None
    technologies_used: List[str] = Field(default_factory=list)
    project_role: Optional[str] = None
    key_features: List[str] = Field(default_factory=list)
    achievements: List[str] = Field(default_factory=list)
    github_url: Optional[str] = None
    live_url: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    source_page: Optional[int] = None
    source_text: str = ""
    source_section: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"


class Phase2TechnicalSkills(BaseModel):
    programming_languages: List[str] = Field(default_factory=list)
    frameworks: List[str] = Field(default_factory=list)
    libraries: List[str] = Field(default_factory=list)
    databases: List[str] = Field(default_factory=list)
    developer_tools: List[str] = Field(default_factory=list)
    cloud_technologies: List[str] = Field(default_factory=list)
    ai_ml_technologies: List[str] = Field(default_factory=list)
    other_technical_skills: List[str] = Field(default_factory=list)
    source_page: Optional[int] = None
    source_text: str = ""
    source_section: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"

    def all_unique(self) -> List[str]:
        seen: set[str] = set()
        out: List[str] = []
        for bucket in (
            self.programming_languages,
            self.frameworks,
            self.libraries,
            self.databases,
            self.developer_tools,
            self.cloud_technologies,
            self.ai_ml_technologies,
            self.other_technical_skills,
        ):
            for sk in bucket:
                cleaned = str(sk).strip()
                if cleaned and cleaned.lower() not in seen:
                    seen.add(cleaned.lower())
                    out.append(cleaned)
        return out


class Phase2CertificationItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    certification_name: Optional[str] = None
    issuing_organization: Optional[str] = None
    issue_date: Optional[str] = None
    expiry_date: Optional[str] = None
    credential_id: Optional[str] = None
    credential_url: Optional[str] = None
    source_page: Optional[int] = None
    source_text: str = ""
    source_section: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"


class Phase2AdditionalInfo(BaseModel):
    achievements: List[str] = Field(default_factory=list)
    awards: List[str] = Field(default_factory=list)
    publications: List[str] = Field(default_factory=list)
    research: List[str] = Field(default_factory=list)
    volunteer_experience: List[str] = Field(default_factory=list)
    languages: List[str] = Field(default_factory=list)
    hobbies: List[str] = Field(default_factory=list)
    positions_of_responsibility: List[str] = Field(default_factory=list)
    professional_memberships: List[str] = Field(default_factory=list)
    references: List[str] = Field(default_factory=list)
    other_information: List[str] = Field(default_factory=list)
    source_page: Optional[int] = None
    source_text: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"


class Phase2CustomSection(BaseModel):
    id: str = Field(default_factory=_new_id)
    section_title: str = "Additional Section"
    items: List[str] = Field(default_factory=list)
    raw_text: str = ""
    source_page: Optional[int] = None
    source_text: str = ""
    confidence: int = 0
    verification_status: FieldVerificationStatus = "needs_review"


class UncategorizedContentItem(BaseModel):
    id: str = Field(default_factory=_new_id)
    text: str
    source_page: Optional[int] = None
    source_section: str = ""
    reason: str = "Could not confidently assign to a standard resume category."
    confidence: int = 0
    verification_status: FieldVerificationStatus = "unclassified"
    assigned_section: Optional[str] = None
    resolved: bool = False


class Phase2ParsedResume(BaseModel):
    personal_info: Phase2PersonalInfo = Field(default_factory=Phase2PersonalInfo)
    professional_summary: Phase2ProfessionalSummary = Field(default_factory=Phase2ProfessionalSummary)
    education: List[Phase2EducationItem] = Field(default_factory=list)
    work_experience: List[Phase2WorkExperienceItem] = Field(default_factory=list)
    internships: List[Phase2InternshipItem] = Field(default_factory=list)
    projects: List[Phase2ProjectItem] = Field(default_factory=list)
    technical_skills: Phase2TechnicalSkills = Field(default_factory=Phase2TechnicalSkills)
    soft_skills: List[str] = Field(default_factory=list)
    skill_proficiencies: Dict[str, Literal["Beginner", "Intermediate", "Advanced"]] = Field(default_factory=dict)
    certifications: List[Phase2CertificationItem] = Field(default_factory=list)
    additional_information: Phase2AdditionalInfo = Field(default_factory=Phase2AdditionalInfo)
    custom_sections: List[Phase2CustomSection] = Field(default_factory=list)
    uncategorized_content: List[UncategorizedContentItem] = Field(default_factory=list)


class ContentVerificationItem(BaseModel):
    item_id: str = Field(default_factory=_new_id)
    original_text: str
    page_number: int = 1
    detected_section: str = "General"
    category: VerificationCategory
    matched_section: Optional[str] = None
    matched_value_preview: Optional[str] = None
    similarity_score: float = 0.0
    reason: str = ""
    user_action: Optional[str] = None
    resolved: bool = False


class SectionConfidenceSummary(BaseModel):
    section_key: str
    label: str
    items_count: int = 0
    confidence_percentage: int = 0
    low_confidence_count: int = 0
    signals: List[str] = Field(default_factory=list)


class ContentVerificationReport(BaseModel):
    total_original_pages: int = 1
    total_extracted_words: int = 0
    total_identified_items: int = 0
    total_successfully_parsed_items: int = 0
    preserved_count: int = 0
    reworded_count: int = 0
    unclassified_count: int = 0
    missing_count: int = 0
    ambiguous_count: int = 0
    unreadable_count: int = 0
    potentially_duplicated_count: int = 0
    content_coverage_percentage: float = 0.0
    strict_preserved_percentage: float = 0.0
    requires_manual_review: bool = False
    section_confidences: List[SectionConfidenceSummary] = Field(default_factory=list)
    items: List[ContentVerificationItem] = Field(default_factory=list)


class Phase2StageInfo(BaseModel):
    key: str
    label: str
    status: Literal["pending", "in_progress", "completed", "failed", "skipped"] = "pending"
    detail: str = ""
    timestamp: Optional[str] = None


class Phase2StatusResponse(BaseModel):
    resume_id: str
    phase2_status: Literal["pending", "parsing", "verifying", "review_required", "completed", "failed"] = "pending"
    phase2_approved: bool = False
    phase2_approved_at: Optional[str] = None
    provider_used: Optional[str] = None
    provider_attempts: List[Dict[str, str]] = Field(default_factory=list)
    chunk_count: int = 0
    chunks_processed: int = 0
    error: Optional[str] = None
    stages: List[Phase2StageInfo] = Field(default_factory=list)


class Phase2ParsedResponse(BaseModel):
    resume_id: str
    phase2_status: str
    phase2_approved: bool
    phase2_provider_used: Optional[str] = None
    parsed_data: Phase2ParsedResume
    initial_parsed_data: Optional[Phase2ParsedResume] = None
    section_reviews: Dict[str, str] = Field(default_factory=dict)
    section_confidences: List[SectionConfidenceSummary] = Field(default_factory=list)
    source_mapping: List[SourceMappingEntry] = Field(default_factory=list)
    verification_report: Optional[ContentVerificationReport] = None


class Phase2MissingContentResponse(BaseModel):
    resume_id: str
    missing_items: List[ContentVerificationItem] = Field(default_factory=list)
    unclassified_items: List[ContentVerificationItem] = Field(default_factory=list)
    ambiguous_items: List[ContentVerificationItem] = Field(default_factory=list)
    unreadable_items: List[ContentVerificationItem] = Field(default_factory=list)
    duplicate_items: List[ContentVerificationItem] = Field(default_factory=list)
    uncategorized_content: List[UncategorizedContentItem] = Field(default_factory=list)


class Phase2ContentResolutionAction(BaseModel):
    item_id: str
    action: Literal["assign_section", "keep_custom_section", "confirm_information"]
    target_section: Optional[str] = None
    custom_section_title: Optional[str] = None
    edited_text: Optional[str] = None


class Phase2UpdateRequest(BaseModel):
    parsed_data: Optional[Phase2ParsedResume] = None
    resolutions: List[Phase2ContentResolutionAction] = Field(default_factory=list)
    section_reviews: Optional[Dict[str, Literal["not_started", "needs_review", "missing_information", "updated", "reviewed"]]] = None


class Phase2ApproveRequest(BaseModel):
    parsed_data: Optional[Phase2ParsedResume] = None
    section_reviews: Optional[Dict[str, str]] = None
    confirm_review_acknowledged: bool = True


ResumeResponse.model_rebuild()


# ── Phase 5: Multi-Page PDF / DOCX Document Generation & Verification Schemas ─

class TemplateDefinitionSchema(BaseModel):
    template_id: str
    name: str
    category: str
    description: str
    best_for: str
    ats_friendly: bool = True
    recommended_section_order: List[str] = Field(default_factory=list)
    default_font_family: str = "inter"
    default_accent_color: str = "#111827"
    header_design: str = "left"
    heading_style: str = "uppercase"
    divider_style: str = "line"
    bullet_style: str = "disc"
    section_spacing: str = "normal"
    preview_layout: str = "classic"


class DocumentCustomizationRequest(BaseModel):
    formatting: FormattingConfig
    section_order: Optional[List[str]] = None


DocumentItemVerificationStatus = Literal[
    "successfully_included",
    "included_with_formatting_changes",
    "missing",
    "potentially_truncated",
    "unreadable_or_unsupported",
]


class DocumentVerificationItem(BaseModel):
    section: str
    label: str
    expected_text: str
    pdf_status: DocumentItemVerificationStatus
    docx_status: DocumentItemVerificationStatus
    detail: str = ""


class DocumentVerificationReport(BaseModel):
    verified: bool = False
    pdf_valid: bool = False
    docx_valid: bool = False
    docx_editable: bool = False
    pdf_page_count: int = 0
    docx_estimated_pages: int = 0
    pdf_word_count: int = 0
    docx_word_count: int = 0
    total_checked_items: int = 0
    successfully_included_count: int = 0
    formatting_changed_count: int = 0
    missing_count: int = 0
    truncated_count: int = 0
    unreadable_count: int = 0
    affected_sections: List[str] = Field(default_factory=list)
    issues: List[str] = Field(default_factory=list)
    items: List[DocumentVerificationItem] = Field(default_factory=list)


class DocumentGenerationStage(BaseModel):
    key: str
    label: str
    status: Literal["pending", "in_progress", "completed", "failed"] = "pending"
    detail: str = ""
    timestamp: Optional[str] = None


class GeneratedDocumentMetadata(BaseModel):
    document_id: str
    resume_id: str
    user_id: str
    resume_version: str
    template_id: str
    formats_available: List[str] = Field(default_factory=lambda: ["pdf", "docx"])
    pdf_filename: str
    docx_filename: str
    page_count: int = 1
    pdf_size_bytes: int = 0
    docx_size_bytes: int = 0
    customization: FormattingConfig
    section_order: List[str] = Field(default_factory=list)
    verification_status: Literal["verified", "verification_failed", "pending"] = "pending"
    verification_report: Optional[DocumentVerificationReport] = None
    created_at: str


class DocumentGenerationStatusResponse(BaseModel):
    resume_id: str
    status: Literal["idle", "generating", "completed", "failed"] = "idle"
    error: Optional[str] = None
    stages: List[DocumentGenerationStage] = Field(default_factory=list)
    latest_document: Optional[GeneratedDocumentMetadata] = None


class DocumentPreviewResponse(BaseModel):
    document_id: str
    resume_id: str
    template_id: str
    page_count: int
    pages: List[str] = Field(default_factory=list)  # Ordered base64 PNG data URIs rendered directly from actual PDF bytes
    pdf_filename: str
    docx_filename: str
    verification_report: Optional[DocumentVerificationReport] = None
