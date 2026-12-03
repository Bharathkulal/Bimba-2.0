"""
backend/app/models/resume.py
----------------------------
MongoDB document models for Resumes and ATS Analysis.
"""
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class ResumeModel(BaseModel):
    id: Optional[str] = Field(None, alias="_id")
    user_id: str
    title: str
    target_role: str = ""
    version: str = "v1.0"
    is_default: bool = False
    source_type: str = "created"  # "created" | "uploaded" | "duplicated"
    processing_status: str = "completed"
    processing_steps: Dict[str, Any] = Field(default_factory=dict)
    content_hash: str = ""
    original_resume: Dict[str, Any] = Field(default_factory=dict)
    original_text: str = ""
    structured_resume_data: Optional[Dict[str, Any]] = None
    edited_resume: Dict[str, Any] = Field(default_factory=dict)
    latest_ats_score: Optional[int] = None
    sections: Optional[Dict[str, Any]] = None  # legacy field preserved read-only if present
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    model_config = {
        "populate_by_name": True,
        "arbitrary_types_allowed": True,
    }


class ATSAnalysisModel(BaseModel):
    id: Optional[str] = Field(None, alias="_id")
    user_id: str
    resume_id: str
    overall_score: int  # 0 to 100 (real calculated score)
    keyword_score: int
    formatting_score: int
    impact_score: int
    breakdown: Dict[str, int] = Field(default_factory=dict)
    matched_keywords: List[str] = Field(default_factory=list)
    missing_keywords: List[str] = Field(default_factory=list)
    skills_analysis: Dict[str, List[str]] = Field(default_factory=dict)
    formatting_issues: List[Dict[str, Any]] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    weaknesses: List[str] = Field(default_factory=list)
    suggested_improvements: List[Dict[str, Any]] = Field(default_factory=list)
    target_role_used: str = ""
    metrics: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    model_config = {
        "populate_by_name": True,
        "arbitrary_types_allowed": True,
    }
