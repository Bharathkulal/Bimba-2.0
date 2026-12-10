"""
app/schemas/placement.py
------------------------
Pydantic schemas for the Placement Officer Portal (`/api/placement/*`).
"""
from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, Tuple
from pydantic import BaseModel, EmailStr, Field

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
