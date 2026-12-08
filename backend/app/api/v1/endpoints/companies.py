"""
app/api/v1/endpoints/companies.py
---------------------------------
Real Company Directory endpoint backed by MongoDB (`db.companies` and `db.jobs`).
Never returns fabricated or hardcoded companies.
  GET /api/v1/companies/
"""
from __future__ import annotations

from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel, Field

from app.api.v1.endpoints.auth import get_current_user
from app.db.mongodb import get_database

router = APIRouter(prefix="/companies", tags=["Companies"])


class CompanyOut(BaseModel):
    id: str
    name: str
    domain: str = ""
    location: str = ""
    tier: str = ""
    open_roles_count: int = 0
    roles: List[str] = Field(default_factory=list)
    tech_stack: List[str] = Field(default_factory=list)
    work_modes: List[str] = Field(default_factory=list)
    source: str = "mongodb"
    overview: str = ""
    external_url: str = ""


@router.get("/", response_model=List[CompanyOut])
async def list_companies(
    q: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Returns companies registered in `db.companies` enriched with real open roles
    from `db.jobs`, plus distinct hiring companies discovered in `db.jobs`.
    """
    by_key: Dict[str, CompanyOut] = {}

    # 1. Explicit company records from `db.companies`
    async for doc in db.companies.find({}).sort("name", 1).limit(100):
        name = str(doc.get("name") or "").strip()
        if not name:
            continue
        key = name.lower()
        by_key[key] = CompanyOut(
            id=str(doc["_id"]),
            name=name,
            domain=str(doc.get("domain") or doc.get("industry") or ""),
            location=str(doc.get("location") or ""),
            tier=str(doc.get("tier") or "Registered Employer"),
            open_roles_count=0,
            roles=list(doc.get("roles") or []),
            tech_stack=list(doc.get("tech_stack") or []),
            work_modes=list(doc.get("work_modes") or []),
            source="mongodb_companies",
            overview=str(doc.get("overview") or doc.get("description") or ""),
            external_url=str(doc.get("website") or doc.get("external_url") or ""),
        )

    # 2. Aggregate active hiring companies from real `db.jobs`
    async for job in db.jobs.find({"is_active": True}).sort("posted_at", -1).limit(200):
        cname = str(job.get("company_name") or job.get("company") or "").strip()
        if not cname:
            continue
        key = cname.lower()
        title = str(job.get("title") or "").strip()
        loc = str(job.get("location") or "").strip()
        wmode = str(job.get("work_mode") or "").strip()
        skills = [str(s).strip() for s in (job.get("skills_required") or []) if str(s).strip()]
        source = str(job.get("source") or "mongodb_jobs")

        if key not in by_key:
            by_key[key] = CompanyOut(
                id=f"job-co-{key[:24]}",
                name=cname,
                domain="Active Hiring Organization",
                location=loc or "Various",
                tier=f"Live via {source}",
                open_roles_count=1,
                roles=[title] if title else [],
                tech_stack=skills[:10],
                work_modes=[wmode] if wmode else [],
                source=source,
                overview=str(job.get("description") or "")[:400],
                external_url=str(job.get("external_url") or ""),
            )
        else:
            entry = by_key[key]
            entry.open_roles_count += 1
            if title and title not in entry.roles and len(entry.roles) < 8:
                entry.roles.append(title)
            if wmode and wmode not in entry.work_modes:
                entry.work_modes.append(wmode)
            for sk in skills:
                if sk not in entry.tech_stack and len(entry.tech_stack) < 12:
                    entry.tech_stack.append(sk)

    companies = list(by_key.values())
    q_lower = (q or "").strip().lower()
    if q_lower:
        companies = [
            c
            for c in companies
            if q_lower in c.name.lower()
            or q_lower in c.domain.lower()
            or q_lower in c.location.lower()
            or any(q_lower in r.lower() for r in c.roles)
            or any(q_lower in t.lower() for t in c.tech_stack)
        ]

    companies.sort(key=lambda c: (-c.open_roles_count, c.name.lower()))
    return companies
