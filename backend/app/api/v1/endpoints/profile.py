"""
app/api/v1/endpoints/profile.py
-------------------------------
User Profile & Career Preferences endpoints backed by MongoDB
(`db.users` + `db.user_profiles`), strictly scoped to the authenticated user.

  GET /api/v1/profile/  — fetch complete profile + calculated completion %
  PUT /api/v1/profile/  — update personal details, education, skills, experience, goals & notifications
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel, Field

from app.api.v1.endpoints.auth import get_current_user
from app.db.mongodb import get_database

router = APIRouter(prefix="/profile", tags=["Profile"])


class NotificationPrefs(BaseModel):
    job_alerts: bool = True
    ats_alerts: bool = True
    ai_tips: bool = True


class ProfilePayload(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=100)
    headline: str = ""
    phone: str = ""
    location: str = ""
    college: str = ""
    program: str = ""
    graduation_year: str = ""
    bio: str = ""
    linkedin: str = ""
    github: str = ""
    portfolio: str = ""
    skills: List[str] = Field(default_factory=list)
    education: List[Dict[str, Any]] = Field(default_factory=list)
    experience: List[Dict[str, Any]] = Field(default_factory=list)
    career_interests: List[str] = Field(default_factory=list)
    preferred_locations: List[str] = Field(default_factory=list)
    preferred_work_mode: str = "Any"
    career_goals: str = ""
    notification_preferences: NotificationPrefs = Field(default_factory=NotificationPrefs)


class ProfileResponse(BaseModel):
    user_id: str
    full_name: str
    email: str
    role: str
    headline: str = ""
    phone: str = ""
    location: str = ""
    college: str = ""
    program: str = ""
    graduation_year: str = ""
    bio: str = ""
    linkedin: str = ""
    github: str = ""
    portfolio: str = ""
    skills: List[str] = Field(default_factory=list)
    education: List[Dict[str, Any]] = Field(default_factory=list)
    experience: List[Dict[str, Any]] = Field(default_factory=list)
    career_interests: List[str] = Field(default_factory=list)
    preferred_locations: List[str] = Field(default_factory=list)
    preferred_work_mode: str = "Any"
    career_goals: str = ""
    notification_preferences: NotificationPrefs = Field(default_factory=NotificationPrefs)
    completion_percentage: int = 0
    updated_at: str = ""


def compute_profile_completion(user: dict, profile: dict) -> int:
    checks = [
        bool((user.get("full_name") or "").strip()),
        bool((profile.get("headline") or "").strip()),
        bool((profile.get("phone") or "").strip()),
        bool((profile.get("location") or "").strip()),
        bool((profile.get("college") or "").strip()),
        bool((profile.get("bio") or "").strip()),
        len(profile.get("skills") or []) >= 3,
        len(profile.get("education") or []) >= 1,
        len(profile.get("career_interests") or []) >= 1,
        bool((profile.get("career_goals") or "").strip()),
    ]
    return round((sum(1 for c in checks if c) / len(checks)) * 100)


def _build_profile_response(user: dict, profile: dict) -> ProfileResponse:
    notif_raw = profile.get("notification_preferences") or {}
    updated_at = profile.get("updated_at") or user.get("updated_at")
    return ProfileResponse(
        user_id=str(user["_id"]),
        full_name=user.get("full_name", ""),
        email=user.get("email", ""),
        role=user.get("role", "student"),
        headline=profile.get("headline", ""),
        phone=profile.get("phone", ""),
        location=profile.get("location", ""),
        college=profile.get("college", ""),
        program=profile.get("program", ""),
        graduation_year=profile.get("graduation_year", ""),
        bio=profile.get("bio", ""),
        linkedin=profile.get("linkedin", ""),
        github=profile.get("github", ""),
        portfolio=profile.get("portfolio", ""),
        skills=[str(s) for s in (profile.get("skills") or [])],
        education=list(profile.get("education") or []),
        experience=list(profile.get("experience") or []),
        career_interests=[str(s) for s in (profile.get("career_interests") or [])],
        preferred_locations=[str(s) for s in (profile.get("preferred_locations") or [])],
        preferred_work_mode=profile.get("preferred_work_mode", "Any"),
        career_goals=profile.get("career_goals", ""),
        notification_preferences=NotificationPrefs.model_validate(notif_raw),
        completion_percentage=compute_profile_completion(user, profile),
        updated_at=updated_at.isoformat() if hasattr(updated_at, "isoformat") else str(updated_at or ""),
    )


@router.get("/", response_model=ProfileResponse)
async def get_my_profile(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    profile = await db.user_profiles.find_one({"user_id": user_id}) or {}
    return _build_profile_response(current_user, profile)


@router.put("/", response_model=ProfileResponse)
async def update_my_profile(
    payload: ProfilePayload,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    now = datetime.now(timezone.utc)

    if payload.full_name is not None:
        await db.users.update_one(
            {"_id": ObjectId(user_id)},
            {"$set": {"full_name": payload.full_name.strip(), "updated_at": now}},
        )

    profile_update = {
        "user_id": user_id,
        "headline": payload.headline.strip(),
        "phone": payload.phone.strip(),
        "location": payload.location.strip(),
        "college": payload.college.strip(),
        "program": payload.program.strip(),
        "graduation_year": payload.graduation_year.strip(),
        "bio": payload.bio.strip(),
        "linkedin": payload.linkedin.strip(),
        "github": payload.github.strip(),
        "portfolio": payload.portfolio.strip(),
        "skills": [s.strip() for s in payload.skills if s.strip()],
        "education": payload.education,
        "experience": payload.experience,
        "career_interests": [s.strip() for s in payload.career_interests if s.strip()],
        "preferred_locations": [s.strip() for s in payload.preferred_locations if s.strip()],
        "preferred_work_mode": payload.preferred_work_mode.strip() or "Any",
        "career_goals": payload.career_goals.strip(),
        "notification_preferences": payload.notification_preferences.model_dump(),
        "updated_at": now,
    }

    await db.user_profiles.update_one(
        {"user_id": user_id},
        {"$set": profile_update, "$setOnInsert": {"created_at": now}},
        upsert=True,
    )

    refreshed_user = await db.users.find_one({"_id": ObjectId(user_id)}) or current_user
    refreshed_profile = await db.user_profiles.find_one({"user_id": user_id}) or profile_update
    return _build_profile_response(refreshed_user, refreshed_profile)
