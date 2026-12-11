"""
app/schemas/placement.py
------------------------
Pydantic schemas for the Placement Officer Portal (`/api/placement/*`).
"""
from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, Tuple
from pydantic import BaseModel, EmailStr, Field, field_validator

PLACEMENT_STATUS_VALUES: Tuple[str, ...] = (
    "Not Registered",
    "Registered",
    "Eligible",
    "Applied",
    "Shortlisted",
    "Interview Scheduled",
    "Selected",
    "Rejected",
    "Placed",
)

PlacementStatusLiteral = Literal[
    "Not Registered",
    "Registered",
    "Eligible",
    "Applied",
    "Shortlisted",
    "Interview Scheduled",
    "Selected",
    "Rejected",
    "Placed",
]

COMPANY_COLLABORATION_STATUSES: Tuple[str, ...] = (
    "Prospect",
    "Contacted",
    "Interested",
    "Partnership Active",
    "Recruitment Ongoing",
    "Inactive",
)

CompanyCollaborationStatusLiteral = Literal[
    "Prospect",
    "Contacted",
    "Interested",
    "Partnership Active",
    "Recruitment Ongoing",
    "Inactive",
]


class PreviousYearComparison(BaseModel):
    previous_academic_year: str
    previous_placed_students: int = 0
    previous_eligible_students: int = 0
    previous_placement_percentage: float = 0.0
    percentage_delta: float = 0.0


class DepartmentStatistic(BaseModel):
    department: str
    total_students: int = 0
    eligible_students: int = 0
    placed_students: int = 0
    placement_percentage: float = 0.0


class PlacementOverviewStats(BaseModel):
    placed: int = 0
    unplaced: int = 0
    participating_in_recruitment: int = 0
    not_yet_placed: int = 0


class PlacementActivityItem(BaseModel):
    id: str
    activity_type: str  # drive_created | student_registered | shortlisted | interview_updated | offer_recorded
    title: str
    description: str = ""
    created_at: str = ""


class UpcomingDriveItem(BaseModel):
    id: str
    company_name: str
    job_role: str
    drive_date: str
    registration_deadline: str = ""
    registered_students_count: int = 0
    status: str = "upcoming"


class PlacementDashboardResponse(BaseModel):
    officer_name: str
    officer_email: str
    college_id: str
    college_name: str
    academic_year: str
    available_academic_years: List[str] = Field(default_factory=list)
    total_students: int = 0
    eligible_students: int = 0
    placed_students: int = 0
    unplaced_students: int = 0
    total_companies: int = 0
    active_drives: int = 0
    total_offers: int = 0
    placement_percentage: float = 0.0
    previous_year_comparison: Optional[PreviousYearComparison] = None
    placement_overview: PlacementOverviewStats = Field(default_factory=PlacementOverviewStats)
    department_statistics: List[DepartmentStatistic] = Field(default_factory=list)
    recent_activities: List[PlacementActivityItem] = Field(default_factory=list)
    upcoming_drives: List[UpcomingDriveItem] = Field(default_factory=list)


class PlacementOfficerProfileResponse(BaseModel):
    user_id: str
    full_name: str
    email: str
    username: Optional[str] = None
    role: str
    college_id: str
    college_name: str
    designation: str = "Placement Officer"
    phone: str = ""
    default_academic_year: str = ""


class PlacementSettingsPayload(BaseModel):
    default_academic_year: str = Field(..., min_length=4, max_length=20)
    min_eligible_cgpa: float = Field(default=6.0, ge=0.0, le=10.0)
    max_backlogs: Optional[int] = Field(default=None, ge=0, le=50)
    email_notifications: bool = True


class PlacementSettingsResponse(PlacementSettingsPayload):
    college_id: str
    college_name: str
    updated_at: str = ""


# ── Placement Student Management Schemas ─────────────────────────────────────


class StudentAnalyticsSummary(BaseModel):
    total_students: int = 0
    department_counts: List[Dict[str, Any]] = Field(default_factory=list)
    eligible_students: int = 0
    ineligible_students: int = 0
    completed_profiles: int = 0
    without_resumes: int = 0
    placed_students: int = 0
    not_yet_placed: int = 0
    active_students: int = 0
    inactive_students: int = 0


class CompanyDriveCriteriaOption(BaseModel):
    id: str
    company_name: str
    job_role: str
    min_cgpa: Optional[float] = None
    max_backlogs: Optional[int] = None
    allowed_departments: List[str] = Field(default_factory=list)


class StudentDirectoryItem(BaseModel):
    id: str
    user_id: str
    full_name: str
    email: str
    username: Optional[str] = None
    usn: str = ""
    avatar_url: str = ""
    department: str = ""
    program: str = ""
    semester: str = ""
    cgpa: Optional[float] = None
    backlogs: int = 0
    placement_status: str = "Registered"
    is_active: bool = True
    eligible: bool = False
    eligibility_reasons: List[str] = Field(default_factory=list)
    has_resume: bool = False
    resume_count: int = 0
    latest_ats_score: Optional[int] = None
    profile_completion: int = 0
    applications_count: int = 0
    offers_count: int = 0
    phone: str = ""
    graduation_year: str = ""
    academic_year: str = ""
    created_at: str = ""


class StudentDirectoryResponse(BaseModel):
    items: List[StudentDirectoryItem] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 15
    total_pages: int = 1
    analytics: StudentAnalyticsSummary = Field(default_factory=StudentAnalyticsSummary)
    departments: List[str] = Field(default_factory=list)
    semesters: List[str] = Field(default_factory=list)
    min_eligible_cgpa: float = 6.0
    max_allowed_backlogs: Optional[int] = None
    company_drives: List[CompanyDriveCriteriaOption] = Field(default_factory=list)


class StudentResumeSummary(BaseModel):
    id: str
    title: str
    source_type: str = "uploaded"
    filename: Optional[str] = None
    cloudinary_url: Optional[str] = None
    page_count: int = 1
    total_words: int = 0
    is_default: bool = False
    phase2_approved: bool = False
    latest_ats_score: Optional[int] = None
    updated_at: str = ""


class StudentATSSummary(BaseModel):
    id: str
    resume_id: str
    overall_score: int = 0
    breakdown: Dict[str, Any] = Field(default_factory=dict)
    target_role_used: str = ""
    created_at: str = ""


class StudentApplicationSummary(BaseModel):
    id: str
    job_id: str = ""
    job_title: str
    company: str
    job_type: str = ""
    status: str = "applied"
    match_score: Optional[int] = None
    applied_at: str = ""


class StudentOfferSummary(BaseModel):
    id: str
    company_name: str
    job_role: str = ""
    package_lpa: Optional[str] = None
    status: str = "offered"
    offer_date: str = ""
    academic_year: str = ""


class StudentCompleteProfileResponse(StudentDirectoryItem):
    headline: str = ""
    bio: str = ""
    location: str = ""
    college_id: str = ""
    college_name: str = ""
    linkedin: str = ""
    github: str = ""
    portfolio: str = ""
    eligible_override: Optional[bool] = None
    technical_skills: List[str] = Field(default_factory=list)
    soft_skills: List[str] = Field(default_factory=list)
    academic_history: List[Dict[str, Any]] = Field(default_factory=list)
    certifications: List[Dict[str, Any]] = Field(default_factory=list)
    projects: List[Dict[str, Any]] = Field(default_factory=list)
    internships_and_experience: List[Dict[str, Any]] = Field(default_factory=list)
    resumes: List[StudentResumeSummary] = Field(default_factory=list)
    latest_ats_analysis: Optional[StudentATSSummary] = None
    applied_jobs: List[StudentApplicationSummary] = Field(default_factory=list)
    placement_offers: List[StudentOfferSummary] = Field(default_factory=list)


class StudentCreatePayload(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    usn: str = Field(default="", max_length=60)
    department: str = Field(default="", max_length=100)
    program: str = Field(default="", max_length=100)
    semester: str = Field(default="", max_length=20)
    cgpa: Optional[float] = Field(default=None, ge=0.0, le=10.0)
    backlogs: int = Field(default=0, ge=0, le=50)
    phone: str = Field(default="", max_length=30)
    location: str = Field(default="", max_length=120)
    graduation_year: str = Field(default="", max_length=20)
    academic_year: str = Field(default="", max_length=20)
    placement_status: Optional[PlacementStatusLiteral] = None
    skills: List[str] = Field(default_factory=list)
    eligible_override: Optional[bool] = None
    initial_password: Optional[str] = Field(default=None, min_length=6, max_length=128)


class StudentUpdatePayload(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    email: Optional[EmailStr] = None
    usn: Optional[str] = Field(default=None, max_length=60)
    department: Optional[str] = Field(default=None, max_length=100)
    program: Optional[str] = Field(default=None, max_length=100)
    semester: Optional[str] = Field(default=None, max_length=20)
    cgpa: Optional[float] = Field(default=None, ge=0.0, le=10.0)
    backlogs: Optional[int] = Field(default=None, ge=0, le=50)
    phone: Optional[str] = Field(default=None, max_length=30)
    location: Optional[str] = Field(default=None, max_length=120)
    headline: Optional[str] = Field(default=None, max_length=200)
    graduation_year: Optional[str] = Field(default=None, max_length=20)
    academic_year: Optional[str] = Field(default=None, max_length=20)
    placement_status: Optional[PlacementStatusLiteral] = None
    skills: Optional[List[str]] = None
    eligible_override: Optional[bool] = None
    clear_eligible_override: bool = False


class StudentStatusTogglePayload(BaseModel):
    is_active: bool


class StudentPlacementStatusUpdatePayload(BaseModel):
    placement_status: PlacementStatusLiteral
    company_name: str = Field(default="", max_length=150)
    notes: str = Field(default="", max_length=400)


class StudentEligibilityConfigPayload(BaseModel):
    min_eligible_cgpa: float = Field(..., ge=0.0, le=10.0)
    max_allowed_backlogs: Optional[int] = Field(default=None, ge=0, le=50)


class StudentImportRowError(BaseModel):
    row_number: int
    email: str = ""
    usn: str = ""
    reason: str


class StudentImportResult(BaseModel):
    imported_count: int = 0
    skipped_duplicate_count: int = 0
    error_count: int = 0
    errors: List[StudentImportRowError] = Field(default_factory=list)
    imported_students: List[StudentDirectoryItem] = Field(default_factory=list)


# ── Placement Company Management Schemas ─────────────────────────────────────


class CompanyCommunicationLog(BaseModel):
    id: str
    log_type: str = "discussion"  # meeting | call | email | discussion | agreement
    summary: str
    discussed_by: str = ""
    meeting_date: str = ""
    follow_up_date: str = ""
    created_at: str = ""


class CompanyDriveRecord(BaseModel):
    id: str
    company_id: str = ""
    company_name: str
    job_role: str
    title: str = ""
    drive_date: str = ""
    registration_deadline: str = ""
    vacancies: int = 0
    applicants_count: int = 0
    shortlisted_count: int = 0
    selected_count: int = 0
    hired_count: int = 0
    salary_package: str = ""
    min_cgpa: Optional[float] = None
    max_backlogs: Optional[int] = None
    branches_eligible: List[str] = Field(default_factory=list)
    status: str = "upcoming"
    academic_year: str = ""


class CompanyJobListingSummary(BaseModel):
    id: str
    title: str
    job_type: str = "Full-Time"
    work_mode: str = "On-site"
    location: str = ""
    salary: str = ""
    skills_required: List[str] = Field(default_factory=list)
    vacancies: Optional[int] = None
    applicants_count: int = 0
    is_active: bool = True
    posted_at: str = ""


class CompanyStudentPipelineItem(BaseModel):
    student_id: str
    full_name: str
    usn: str = ""
    department: str = ""
    email: str = ""
    role: str = ""
    stage: str = "Applied"  # Applied | Shortlisted | Selected | Hired | Rejected
    package_lpa: Optional[str] = None
    record_date: str = ""


class CompanyAnalyticsSummary(BaseModel):
    total_companies: int = 0
    active_partner_companies: int = 0
    companies_contacted: int = 0
    companies_offering_internships: int = 0
    companies_offering_fulltime: int = 0
    total_recruitment_drives: int = 0
    total_students_hired: int = 0
    archived_companies: int = 0
    top_recruiting_companies: List[Dict[str, Any]] = Field(default_factory=list)


class CompanyDirectoryItem(BaseModel):
    id: str
    college_id: str
    name: str
    logo_url: str = ""
    industry: str = ""
    website: str = ""
    description: str = ""
    location: str = ""
    company_size: str = ""
    hr_name: str = ""
    hr_email: str = ""
    hr_phone: str = ""
    linkedin_url: str = ""
    collaboration_status: str = "Prospect"
    is_archived: bool = False
    follow_up_date: str = ""
    partnership_agreement: str = ""
    notes: str = ""
    jobs_count: int = 0
    internships_count: int = 0
    total_openings_count: int = 0
    drives_count: int = 0
    students_hired: int = 0
    applicants_count: int = 0
    created_at: str = ""
    updated_at: str = ""


class CompanyDirectoryResponse(BaseModel):
    items: List[CompanyDirectoryItem] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 12
    total_pages: int = 1
    analytics: CompanyAnalyticsSummary = Field(default_factory=CompanyAnalyticsSummary)
    industries: List[str] = Field(default_factory=list)
    locations: List[str] = Field(default_factory=list)


class CompanyCompleteProfileResponse(CompanyDirectoryItem):
    communication_logs: List[CompanyCommunicationLog] = Field(default_factory=list)
    recruitment_drives: List[CompanyDriveRecord] = Field(default_factory=list)
    jobs_and_internships: List[CompanyJobListingSummary] = Field(default_factory=list)
    placement_activities: List[PlacementActivityItem] = Field(default_factory=list)
    applicants: List[CompanyStudentPipelineItem] = Field(default_factory=list)
    shortlisted_students: List[CompanyStudentPipelineItem] = Field(default_factory=list)
    selected_students: List[CompanyStudentPipelineItem] = Field(default_factory=list)
    hiring_history: List[CompanyStudentPipelineItem] = Field(default_factory=list)


class CompanyCreatePayload(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    logo_url: str = Field(default="", max_length=600)
    industry: str = Field(default="", max_length=120)
    website: str = Field(default="", max_length=300)
    description: str = Field(default="", max_length=3000)
    location: str = Field(default="", max_length=150)
    company_size: str = Field(default="", max_length=60)
    hr_name: str = Field(default="", max_length=120)
    hr_email: Optional[EmailStr] = None
    hr_phone: str = Field(default="", max_length=40)
    linkedin_url: str = Field(default="", max_length=400)
    collaboration_status: CompanyCollaborationStatusLiteral = "Prospect"
    follow_up_date: str = Field(default="", max_length=40)
    partnership_agreement: str = Field(default="", max_length=1000)
    notes: str = Field(default="", max_length=2000)

    @field_validator("hr_email", mode="before")
    @classmethod
    def _empty_hr_email_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and not v.strip():
            return None
        return v


class CompanyUpdatePayload(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    logo_url: Optional[str] = Field(default=None, max_length=600)
    industry: Optional[str] = Field(default=None, max_length=120)
    website: Optional[str] = Field(default=None, max_length=300)
    description: Optional[str] = Field(default=None, max_length=3000)
    location: Optional[str] = Field(default=None, max_length=150)
    company_size: Optional[str] = Field(default=None, max_length=60)
    hr_name: Optional[str] = Field(default=None, max_length=120)
    hr_email: Optional[EmailStr] = None
    hr_phone: Optional[str] = Field(default=None, max_length=40)
    linkedin_url: Optional[str] = Field(default=None, max_length=400)
    collaboration_status: Optional[CompanyCollaborationStatusLiteral] = None
    follow_up_date: Optional[str] = Field(default=None, max_length=40)
    partnership_agreement: Optional[str] = Field(default=None, max_length=1000)
    notes: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("hr_email", mode="before")
    @classmethod
    def _empty_hr_email_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and not v.strip():
            return None
        return v


class CompanyStatusUpdatePayload(BaseModel):
    collaboration_status: CompanyCollaborationStatusLiteral
    notes: str = Field(default="", max_length=500)


class CompanyArchivePayload(BaseModel):
    is_archived: bool


class CompanyCommunicationPayload(BaseModel):
    log_type: Literal["meeting", "call", "email", "discussion", "agreement"] = "discussion"
    summary: str = Field(..., min_length=2, max_length=1500)
    meeting_date: str = Field(default="", max_length=40)
    follow_up_date: str = Field(default="", max_length=40)
    partnership_agreement: Optional[str] = Field(default=None, max_length=1000)


class CompanyDriveCreatePayload(BaseModel):
    job_role: str = Field(..., min_length=2, max_length=150)
    drive_date: str = Field(..., min_length=4, max_length=40)
    registration_deadline: str = Field(default="", max_length=40)
    vacancies: int = Field(default=1, ge=0, le=5000)
    salary_package: str = Field(default="", max_length=80)
    min_cgpa: Optional[float] = Field(default=None, ge=0.0, le=10.0)
    max_backlogs: Optional[int] = Field(default=None, ge=0, le=50)
    branches_eligible: List[str] = Field(default_factory=list)
    status: Literal["upcoming", "ongoing", "completed", "cancelled"] = "upcoming"
    academic_year: str = Field(default="", max_length=20)


class CompanyJobCreatePayload(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    job_type: Literal["Full-Time", "Internship", "Part-Time"] = "Full-Time"
    work_mode: Literal["On-site", "Hybrid", "Remote"] = "On-site"
    location: str = Field(default="", max_length=150)
    salary: str = Field(default="", max_length=100)
    description: str = Field(default="", max_length=4000)
    skills_required: List[str] = Field(default_factory=list)
    vacancies: int = Field(default=1, ge=1, le=5000)
