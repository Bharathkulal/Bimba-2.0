"""
app/schemas/placement.py
------------------------
Pydantic schemas for the Placement Officer Portal (`/api/placement/*`).
"""
from __future__ import annotations

from typing import List, Optional
from pydantic import BaseModel, Field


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
    email_notifications: bool = True


class PlacementSettingsResponse(PlacementSettingsPayload):
    college_id: str
    college_name: str
    updated_at: str = ""
