"""
app/services/job_sources.py
---------------------------
Phase 6 Real Job & Internship Data Integration + Normalization + Duplicate Detection.

Supported Sources:
  Public Official APIs (No credentials required):
    1. Remotive  — https://remotive.com/api/remote-jobs
    2. Arbeitnow — https://www.arbeitnow.com/api/job-board-api
    3. The Muse  — https://www.themuse.com/api/public/jobs

  Authenticated Official APIs (Enabled when real credentials are configured in .env):
    4. JSearch (RapidAPI) — RAPIDAPI_KEY
    5. Adzuna API         — ADZUNA_APP_ID + ADZUNA_APP_KEY

Strict Integrity Rules:
  - Never scrape websites against terms or bypass anti-bot protections.
  - Never invent company names, salaries, descriptions, deadlines, or application links.
  - Use null / "Not disclosed" for missing fields and preserve original source URLs.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.parse import urlparse, urlunparse

import httpx

from app.core.config import settings
from app.schemas.jobs import JobProviderStatus
from app.services.ats_scorer import KNOWN_TECH_KEYWORDS, strip_html

logger = logging.getLogger(__name__)

_EXTRA_JOB_TECH_KEYWORDS: Set[str] = KNOWN_TECH_KEYWORDS | {
    "c", "r", "scala", "kotlin", "swift", "php", "ruby", "spark", "kafka", "airflow",
    "Snowflake".lower(), "dbt", "terraform", "ansible", "jenkins", "prometheus", "grafana",
    "hugging face", "transformers", "opencv", "spacy", "fastapi", "pydantic", "celery",
    "matplotlib", "seaborn", "plotly", "streamlit", "gradio", "mlops", "vector database",
    "pinecone", "chromadb", "supabase", "firebase", "vercel", "netlify", "vite",
    "tailwind css", "redux", "zustand", "linux", "bash", "powershell",
}

_DISTINCT_ROLE_TOKENS: Set[str] = {
    "intern", "internship", "werkstudent", "fresher", "junior", "associate", "mid",
    "senior", "staff", "principal", "lead", "manager", "director", "architect",
    "frontend", "backend", "fullstack", "full-stack", "devops", "cloud", "data",
    "ml", "ai", "mobile", "android", "ios", "qa", "security", "sre",
    "i", "ii", "iii", "iv",
}


def _is_configured_credential(val: Optional[str]) -> bool:
    if not val:
        return False
    v = val.strip().lower()
    if not v or v.startswith("your-") or v in {"changeme", "none", "null"}:
        return False
    return len(v) >= 6


def get_provider_configurations() -> List[JobProviderStatus]:
    """Return transparent availability status for every integrated job provider."""
    rapidapi_host = (getattr(settings, "JSEARCH_RAPIDAPI_HOST", "") or "jsearch.p.rapidapi.com").strip().lower()
    is_linkedin_rapidapi = "linkedin" in rapidapi_host
    rapid_provider_name = "LinkedIn (RapidAPI)" if is_linkedin_rapidapi else "JSearch"
    rapid_label = "LinkedIn Job Search (RapidAPI)" if is_linkedin_rapidapi else "JSearch (RapidAPI Multi-Board)"
    jsearch_ok = _is_configured_credential(settings.RAPIDAPI_KEY)
    adzuna_ok = _is_configured_credential(settings.ADZUNA_APP_ID) and _is_configured_credential(
        settings.ADZUNA_APP_KEY
    )
    return [
        JobProviderStatus(
            provider="Remotive",
            label="Remotive Remote Tech Board",
            requires_credentials=False,
            configured=True,
            status="available",
            message="Public API ready (no key required).",
        ),
        JobProviderStatus(
            provider="Arbeitnow",
            label="Arbeitnow Jobs & Internships",
            requires_credentials=False,
            configured=True,
            status="available",
            message="Public API ready (EU, Germany & Remote roles).",
        ),
        JobProviderStatus(
            provider="The Muse",
            label="The Muse Public Jobs Feed",
            requires_credentials=False,
            configured=True,
            status="available",
            message="Public API ready for tech & internship feeds.",
        ),
        JobProviderStatus(
            provider=rapid_provider_name,
            label=rapid_label,
            requires_credentials=True,
            configured=jsearch_ok,
            status="available" if jsearch_ok else "unconfigured",
            message=(
                f"RapidAPI ({rapidapi_host}) credentials configured."
                if jsearch_ok
                else "Set RAPIDAPI_KEY in backend/.env to enable RapidAPI LinkedIn / JSearch feeds."
            ),
            required_env_vars=["RAPIDAPI_KEY"],
        ),
        JobProviderStatus(
            provider="Adzuna",
            label="Adzuna Jobs API",
            requires_credentials=True,
            configured=adzuna_ok,
            status="available" if adzuna_ok else "unconfigured",
            message=(
                "Adzuna API credentials configured."
                if adzuna_ok
                else "Set ADZUNA_APP_ID and ADZUNA_APP_KEY in backend/.env to enable Adzuna regional feeds."
            ),
            required_env_vars=["ADZUNA_APP_ID", "ADZUNA_APP_KEY"],
        ),
    ]


def clean_html_description(raw_html: str, max_chars: int = 4500) -> str:
    txt, lines = strip_html(raw_html or "")
    joined = "\n".join(lines) if lines else txt
    return joined[:max_chars].strip()


def extract_skills_split(
    title: str,
    description: str,
    explicit_tags: Optional[List[str]] = None,
) -> Tuple[List[str], List[str]]:
    """
    Deterministically extract required_skills and preferred_skills ("nice to have")
    from job text and explicit provider tags. Never invents absent skills.
    """
    full_text = f"{title or ''}\n{description or ''}"
    lower = full_text.lower()

    # Detect preferred / bonus section boundary if present
    pref_match = re.search(
        r"(?:nice\s+to\s+have|preferred\s+(?:skills|qualifications)|bonus\s+points|good\s+to\s+have)([\s\S]{0,900})",
        lower,
    )
    pref_window = pref_match.group(1) if pref_match else ""

    required: List[str] = []
    preferred: List[str] = []
    seen: Set[str] = set()

    def _format_kw(k: str) -> str:
        special = {
            "ai": "AI", "ml": "ML", "nlp": "NLP", "llm": "LLM", "rag": "RAG",
            "sql": "SQL", "nosql": "NoSQL", "aws": "AWS", "gcp": "GCP", "api": "API",
            "rest": "REST", "oop": "OOP", "ci/cd": "CI/CD", "sre": "SRE", "css": "CSS",
            "html": "HTML", "php": "PHP", "c++": "C++", "c#": "C#",
            "next.js": "Next.js", "node.js": "Node.js", "fastapi": "FastAPI",
            "pytorch": "PyTorch", "tensorflow": "TensorFlow", "mongodb": "MongoDB",
            "postgresql": "PostgreSQL", "mysql": "MySQL", "github actions": "GitHub Actions",
            "power bi": "Power BI", "mlops": "MLOps", "opencv": "OpenCV",
        }
        return special.get(k.lower(), k.title())

    for tag in explicit_tags or []:
        t = str(tag).strip()
        if t and len(t) <= 32 and t.lower() not in seen:
            seen.add(t.lower())
            required.append(t)

    for kw in sorted(_EXTRA_JOB_TECH_KEYWORDS):
        if kw in seen:
            continue
        pattern = r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])"
        if re.search(pattern, lower):
            seen.add(kw)
            formatted = _format_kw(kw)
            # Check if it ONLY appears inside the preferred/bonus snippet
            if pref_window and re.search(pattern, pref_window):
                non_pref_text = lower.replace(pref_window, "")
                if not re.search(pattern, non_pref_text):
                    preferred.append(formatted)
                    continue
            required.append(formatted)

    return required[:16], preferred[:8]


def extract_experience_info(title: str, description: str, job_type: str) -> Tuple[str, str, bool]:
    """
    Returns (experience_requirements, experience_level, fresher_friendly).
    Honest extraction without inventing requirements if unstated.
    """
    text = f"{title or ''} {description or ''}".lower()

    if job_type.lower() == "internship" or any(k in title.lower() for k in ("intern", "werkstudent", "trainee", "apprentice")):
        return "0-1 years (Student / Internship)", "Student / Fresher", True

    # Look for explicit year patterns like "3+ years", "2-4 years", "0-2 years"
    yr_match = re.search(r"(\d+)\s*(?:\+|to|-|–)\s*(\d+)?\s*(?:years?|yrs?)\b", text)
    fresher_keywords = (
        "fresher", "freshers", "entry level", "entry-level", "graduate", "new grad",
        "recent graduate", "0-1 year", "0-2 year", "no prior experience", "junior",
    )
    has_fresher_signal = any(fk in text for fk in fresher_keywords)

    if yr_match:
        low = int(yr_match.group(1))
        high = int(yr_match.group(2)) if yr_match.group(2) else None
        req_str = f"{low}-{high} years" if high else f"{low}+ years"
        if low == 0 or (low == 1 and has_fresher_signal):
            return f"{req_str} (Fresher / Entry-level friendly)", "Entry-level", True
        if low <= 2:
            return req_str, "Entry-level", has_fresher_signal
        if low <= 5:
            return req_str, "Mid-level", False
        return req_str, "Senior", False

    if any(k in title.lower() for k in ("senior", "staff", "principal", "lead", "architect")):
        return "Senior level experience expected", "Senior", False
    if has_fresher_signal:
        return "Fresher / Entry-level friendly", "Student / Fresher", True

    return "Not disclosed", "Not disclosed", False


def extract_education_requirements(description: str) -> str:
    text = (description or "").lower()
    if not text:
        return "Not disclosed"

    if any(k in text for k in ("phd", "doctorate")):
        if "bachelor" in text or "master" in text:
            return "Bachelor's / Master's / PhD in Computer Science or related field"
        return "PhD / Doctorate in relevant field"
    if any(k in text for k in ("master's", "masters", "m.tech", "mca", "m.sc", "ms in")):
        if "bachelor" in text:
            return "Bachelor's or Master's degree in CS, Engineering, or equivalent"
        return "Master's degree in relevant technical field"
    if any(k in text for k in ("bachelor", "b.tech", "b.e.", "bca", "b.sc", "undergraduate", "degree in computer", "pursuing a degree")):
        return "Bachelor's degree (or currently pursuing CS / IT / Engineering)"
    if any(k in text for k in ("no degree required", "degree not required", "or equivalent experience")):
        return "Degree optional / equivalent practical experience"
    return "Not disclosed"


def parse_salary_info(raw_salary: str = "", min_val: Any = None, max_val: Any = None, currency: Optional[str] = None) -> Tuple[str, str, Optional[str], Optional[float], Optional[float]]:
    """
    Normalize salary cleanly without inventing missing numbers.
    Returns (salary_raw_for_legacy, salary_display, currency, min_numeric, max_numeric).
    """
    if min_val is not None or max_val is not None:
        try:
            lo = float(min_val) if min_val is not None else None
            hi = float(max_val) if max_val is not None else None
            curr = currency or "USD"
            if lo is not None and hi is not None and lo != hi:
                display = f"{curr} {int(lo):,} - {int(hi):,}"
            elif lo is not None:
                display = f"{curr} {int(lo):,}+"
            else:
                display = f"Up to {curr} {int(hi):,}"
            return display, display, curr, lo, hi
        except (TypeError, ValueError):
            pass

    cleaned = str(raw_salary or "").strip()
    if not cleaned:
        return "", "Not disclosed", None, None, None

    curr_detected = currency
    if "₹" in cleaned or "inr" in cleaned.lower() or "lpa" in cleaned.lower():
        curr_detected = "INR"
    elif "€" in cleaned or "eur" in cleaned.lower():
        curr_detected = "EUR"
    elif "£" in cleaned or "gbp" in cleaned.lower():
        curr_detected = "GBP"
    elif "$" in cleaned or "usd" in cleaned.lower():
        curr_detected = "USD"

    nums = re.findall(r"\d+(?:[.,]\d+)?", cleaned.replace(",", ""))
    parsed_nums: List[float] = []
    for n in nums[:2]:
        try:
            val = float(n)
            # handle "80k" shorthand safely
            if re.search(rf"\b{re.escape(n.split('.')[0])}\s*k\b", cleaned.lower()) and val < 1000:
                val *= 1000
            parsed_nums.append(val)
        except ValueError:
            pass

    lo_num = parsed_nums[0] if len(parsed_nums) >= 1 else None
    hi_num = parsed_nums[1] if len(parsed_nums) >= 2 else lo_num
    return cleaned, cleaned, curr_detected, lo_num, hi_num


def normalize_employment_type(title: str, raw_type: str = "") -> str:
    combined = f"{title or ''} {raw_type or ''}".lower()
    if any(k in combined for k in ("intern", "werkstudent", "apprentice", "trainee")):
        return "Internship"
    if "part-time" in combined or "part time" in combined or "teilzeit" in combined:
        return "Part-Time"
    if "contract" in combined or "freelance" in combined:
        return "Contract"
    return "Full-Time"


def normalize_work_mode(location: str = "", raw_remote: Optional[bool] = None, raw_mode: str = "") -> str:
    combined = f"{location or ''} {raw_mode or ''}".lower()
    if raw_remote is True or "remote" in combined or "work from home" in combined or "wfh" in combined:
        if "hybrid" in combined:
            return "Hybrid"
        return "Remote"
    if "hybrid" in combined:
        return "Hybrid"
    return "On-site"


def _parse_iso_datetime(val: Any, fallback: datetime) -> datetime:
    if isinstance(val, datetime):
        return val if val.tzinfo else val.replace(tzinfo=timezone.utc)
    if isinstance(val, (int, float)) and val > 10_000_000:
        try:
            return datetime.fromtimestamp(float(val), tz=timezone.utc)
        except Exception:
            return fallback
    if isinstance(val, str) and val.strip():
        try:
            cleaned = val.strip().replace("Z", "+00:00")
            dt = datetime.fromisoformat(cleaned)
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except Exception:
            pass
    return fallback


def sanitize_external_url(url: Optional[str]) -> str:
    """Allow only valid http/https URLs; strips javascript:/data:/vbscript: schemes."""
    raw = str(url or "").strip()
    if not raw:
        return ""
    try:
        parsed = urlparse(raw)
        if parsed.scheme.lower() in ("http", "https") and parsed.netloc:
            return raw
    except Exception:
        pass
    return ""


def build_normalized_job(
    *,
    external_id: str,
    title: str,
    company_name: str,
    location: str,
    description: str,
    external_url: str,
    source: str,
    raw_job_type: str = "",
    raw_work_mode: str = "",
    is_remote: Optional[bool] = None,
    explicit_tags: Optional[List[str]] = None,
    raw_salary: str = "",
    min_salary: Any = None,
    max_salary: Any = None,
    currency: Optional[str] = None,
    company_logo: Optional[str] = None,
    posted_at: Any = None,
    expiry_date: Optional[str] = None,
) -> Dict[str, Any]:
    """Produce a normalized, database-ready real job listing document."""
    now = datetime.now(timezone.utc)
    clean_title = title.strip()
    clean_company = company_name.strip()
    clean_loc = location.strip() or ("Remote" if is_remote else "Not disclosed")
    clean_desc = clean_html_description(description)
    jtype = normalize_employment_type(clean_title, raw_job_type)
    wmode = normalize_work_mode(clean_loc, is_remote, raw_work_mode)
    req_skills, pref_skills = extract_skills_split(clean_title, clean_desc, explicit_tags)
    exp_req, exp_level, fresher_friendly = extract_experience_info(clean_title, clean_desc, jtype)
    edu_req = extract_education_requirements(clean_desc)
    sal_legacy, sal_display, curr, lo_num, hi_num = parse_salary_info(
        raw_salary=raw_salary, min_val=min_salary, max_val=max_salary, currency=currency
    )
    published_dt = _parse_iso_datetime(posted_at, now)

    return {
        "external_id": external_id,
        "title": clean_title,
        "company_name": clean_company,
        "company_logo": sanitize_external_url(company_logo) or None,
        "location": clean_loc,
        "job_type": jtype,
        "work_mode": wmode,
        "salary": sal_legacy,
        "salary_display": sal_display,
        "currency": curr,
        "min_salary_numeric": lo_num,
        "max_salary_numeric": hi_num,
        "description": clean_desc,
        "skills_required": req_skills,
        "preferred_skills": pref_skills,
        "experience_requirements": exp_req,
        "experience_level": exp_level,
        "fresher_friendly": fresher_friendly,
        "education_requirements": edu_req,
        "external_url": sanitize_external_url(external_url),
        "original_listing_url": sanitize_external_url(external_url),
        "source": source,
        "sources": [source],
        "is_active": True,
        "listing_status": "active",
        "posted_at": published_dt,
        "expiry_date": expiry_date,
        "last_verified_at": now,
    }


def _canonical_url(url: str) -> str:
    if not url:
        return ""
    try:
        parsed = urlparse(url.strip())
        clean_path = parsed.path.rstrip("/").lower()
        return urlunparse((parsed.scheme.lower(), parsed.netloc.lower(), clean_path, "", "", ""))
    except Exception:
        return url.strip().lower()


def _normalize_company(name: str) -> str:
    cleaned = re.sub(r"\b(inc|llc|ltd|limited|gmbh|pvt|private|corp|corporation|co|technologies|tech)\b\.?", "", (name or "").lower())
    return re.sub(r"[^a-z0-9]+", " ", cleaned).strip()


def _normalize_title_tokens(title: str) -> Tuple[str, Set[str]]:
    tokens = [t for t in re.findall(r"[a-z0-9]+", (title or "").lower()) if t]
    special = {t for t in tokens if t in _DISTINCT_ROLE_TOKENS}
    return " ".join(tokens), special


def _description_similarity(a: str, b: str) -> float:
    a_snip = (a or "")[:600].lower().strip()
    b_snip = (b or "")[:600].lower().strip()
    if not a_snip or not b_snip:
        return 0.0
    return SequenceMatcher(None, a_snip, b_snip).ratio()


def deduplicate_job_listings(listings: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], int]:
    """
    Detect & merge duplicate listings across providers while preserving source attribution.
    Strictly prevents merging distinct positions (e.g. Frontend Intern vs Senior Backend Engineer)
    from the same company.
    Returns (deduplicated_list, duplicate_merges_count).
    """
    deduped: List[Dict[str, Any]] = []
    by_ext_id: Dict[str, int] = {}
    by_url: Dict[str, int] = {}
    merges = 0

    def _merge_into(existing: Dict[str, Any], incoming: Dict[str, Any]) -> None:
        nonlocal merges
        merges += 1
        existing_sources = list(existing.get("sources") or ([existing["source"]] if existing.get("source") else []))
        for src in incoming.get("sources") or ([incoming["source"]] if incoming.get("source") else []):
            if src not in existing_sources:
                existing_sources.append(src)
        existing["sources"] = existing_sources

        # Keep richer description, salary, logo, and union of skills
        if len(incoming.get("description") or "") > len(existing.get("description") or ""):
            existing["description"] = incoming["description"]
        if not existing.get("salary") and incoming.get("salary"):
            existing["salary"] = incoming["salary"]
            existing["salary_display"] = incoming.get("salary_display") or incoming["salary"]
            existing["currency"] = incoming.get("currency")
            existing["min_salary_numeric"] = incoming.get("min_salary_numeric")
            existing["max_salary_numeric"] = incoming.get("max_salary_numeric")
        if not existing.get("company_logo") and incoming.get("company_logo"):
            existing["company_logo"] = incoming["company_logo"]

        req_seen = {s.lower() for s in existing.get("skills_required") or []}
        for s in incoming.get("skills_required") or []:
            if s.lower() not in req_seen:
                req_seen.add(s.lower())
                existing.setdefault("skills_required", []).append(s)

    for item in listings:
        ext_id = (item.get("external_id") or "").strip()
        canon_url = _canonical_url(item.get("external_url") or "")

        if ext_id and ext_id in by_ext_id:
            _merge_into(deduped[by_ext_id[ext_id]], item)
            continue
        if canon_url and canon_url in by_url:
            _merge_into(deduped[by_url[canon_url]], item)
            continue

        comp_norm = _normalize_company(item.get("company_name") or "")
        title_norm, special_tokens = _normalize_title_tokens(item.get("title") or "")
        loc_norm = (item.get("location") or "").lower().strip()

        matched_idx: Optional[int] = None
        for idx, existing in enumerate(deduped):
            ex_comp = _normalize_company(existing.get("company_name") or "")
            if not comp_norm or comp_norm != ex_comp:
                continue
            ex_title, ex_special = _normalize_title_tokens(existing.get("title") or "")
            # Never merge if role-differentiating tokens (intern/senior/frontend/backend/etc.) differ
            if special_tokens != ex_special:
                continue
            title_sim = SequenceMatcher(None, title_norm, ex_title).ratio()
            if title_sim < 0.88:
                continue
            ex_loc = (existing.get("location") or "").lower().strip()
            same_loc = (
                loc_norm == ex_loc
                or loc_norm in ex_loc
                or ex_loc in loc_norm
                or (item.get("work_mode") == "Remote" and existing.get("work_mode") == "Remote")
            )
            if same_loc or _description_similarity(item.get("description", ""), existing.get("description", "")) >= 0.72:
                matched_idx = idx
                break

        if matched_idx is not None:
            _merge_into(deduped[matched_idx], item)
        else:
            new_idx = len(deduped)
            copy_item = dict(item)
            copy_item.setdefault("sources", [copy_item["source"]] if copy_item.get("source") else [])
            deduped.append(copy_item)
            if ext_id:
                by_ext_id[ext_id] = new_idx
            if canon_url:
                by_url[canon_url] = new_idx

    return deduped, merges


async def fetch_live_jobs_from_providers(
    career_interests: Optional[List[str]] = None,
    preferred_locations: Optional[List[str]] = None,
) -> Tuple[List[Dict[str, Any]], List[str], List[str], List[JobProviderStatus], int]:
    """
    Query verified public and configured authenticated job APIs, normalize every listing,
    and deduplicate across providers.
    Returns (listings, succeeded_names, failed_messages, provider_statuses, dup_merges_count).
    """
    collected: List[Dict[str, Any]] = []
    succeeded: List[str] = []
    failed: List[str] = []
    statuses = get_provider_configurations()
    status_by_name = {s.provider: s for s in statuses}

    async with httpx.AsyncClient(timeout=14.0, follow_redirects=True) as client:
        # 1. Remotive (Public Remote Tech API)
        try:
            r = await client.get("https://remotive.com/api/remote-jobs", params={"limit": 35})
            if r.status_code == 200:
                items = r.json().get("jobs") or []
                cnt = 0
                for item in items[:35]:
                    title = str(item.get("title") or "").strip()
                    company = str(item.get("company_name") or "").strip()
                    url = str(item.get("url") or "").strip()
                    if not title or not company or not url:
                        continue
                    collected.append(
                        build_normalized_job(
                            external_id=f"remotive:{item.get('id')}",
                            title=title,
                            company_name=company,
                            company_logo=item.get("company_logo"),
                            location=str(item.get("candidate_required_location") or "Worldwide"),
                            description=str(item.get("description") or ""),
                            external_url=url,
                            source="Remotive",
                            raw_job_type=str(item.get("job_type") or ""),
                            is_remote=True,
                            explicit_tags=item.get("tags") or [],
                            raw_salary=str(item.get("salary") or ""),
                            posted_at=item.get("publication_date"),
                        )
                    )
                    cnt += 1
                succeeded.append("Remotive")
                status_by_name["Remotive"].fetched_count = cnt
                status_by_name["Remotive"].message = f"Fetched {cnt} verified remote listings."
            else:
                msg = f"Remotive HTTP {r.status_code}"
                failed.append(msg)
                status_by_name["Remotive"].status = "error"
                status_by_name["Remotive"].message = msg
        except Exception as exc:
            msg = f"Remotive ({exc})"
            failed.append(msg)
            status_by_name["Remotive"].status = "error"
            status_by_name["Remotive"].message = msg

        # 2. Arbeitnow (Public Tech & Internship API)
        try:
            r = await client.get("https://www.arbeitnow.com/api/job-board-api")
            if r.status_code == 200:
                items = r.json().get("data") or []
                cnt = 0
                for item in items[:35]:
                    title = str(item.get("title") or "").strip()
                    company = str(item.get("company_name") or "").strip()
                    url = str(item.get("url") or "").strip()
                    if not title or not company or not url:
                        continue
                    types = " ".join(item.get("job_types") or [])
                    collected.append(
                        build_normalized_job(
                            external_id=f"arbeitnow:{item.get('slug')}",
                            title=title,
                            company_name=company,
                            location=str(item.get("location") or ""),
                            description=str(item.get("description") or ""),
                            external_url=url,
                            source="Arbeitnow",
                            raw_job_type=types,
                            is_remote=bool(item.get("remote")),
                            explicit_tags=item.get("tags") or [],
                            posted_at=item.get("created_at"),
                        )
                    )
                    cnt += 1
                succeeded.append("Arbeitnow")
                status_by_name["Arbeitnow"].fetched_count = cnt
                status_by_name["Arbeitnow"].message = f"Fetched {cnt} listings."
            else:
                msg = f"Arbeitnow HTTP {r.status_code}"
                failed.append(msg)
                status_by_name["Arbeitnow"].status = "error"
                status_by_name["Arbeitnow"].message = msg
        except Exception as exc:
            msg = f"Arbeitnow ({exc})"
            failed.append(msg)
            status_by_name["Arbeitnow"].status = "error"
            status_by_name["Arbeitnow"].message = msg

        # 3. The Muse Public Engineering / Data Jobs API
        try:
            r = await client.get(
                "https://www.themuse.com/api/public/jobs",
                params={"category": "Software Engineering", "page": 1},
            )
            if r.status_code == 200:
                items = r.json().get("results") or []
                cnt = 0
                for item in items[:25]:
                    title = str(item.get("name") or "").strip()
                    company = str((item.get("company") or {}).get("name") or "").strip()
                    url = str((item.get("refs") or {}).get("landing_page") or "").strip()
                    if not title or not company or not url:
                        continue
                    locs = [str(l.get("name") or "") for l in (item.get("locations") or []) if l.get("name")]
                    levels = [str(lv.get("name") or "") for lv in (item.get("levels") or []) if lv.get("name")]
                    loc_str = ", ".join(locs[:3]) or "Not disclosed"
                    collected.append(
                        build_normalized_job(
                            external_id=f"themuse:{item.get('id')}",
                            title=title,
                            company_name=company,
                            location=loc_str,
                            description=str(item.get("contents") or ""),
                            external_url=url,
                            source="The Muse",
                            raw_job_type=" ".join(levels),
                            is_remote="remote" in loc_str.lower() or "flexible" in loc_str.lower(),
                            posted_at=item.get("publication_date"),
                        )
                    )
                    cnt += 1
                succeeded.append("The Muse")
                status_by_name["The Muse"].fetched_count = cnt
                status_by_name["The Muse"].message = f"Fetched {cnt} listings."
            else:
                msg = f"The Muse HTTP {r.status_code}"
                failed.append(msg)
                status_by_name["The Muse"].status = "error"
                status_by_name["The Muse"].message = msg
        except Exception as exc:
            msg = f"The Muse ({exc})"
            failed.append(msg)
            status_by_name["The Muse"].status = "error"
            status_by_name["The Muse"].message = msg

        # 4. RapidAPI (LinkedIn Job Search API or JSearch) — ONLY if RAPIDAPI_KEY is configured
        rapid_key_name = "LinkedIn (RapidAPI)" if "LinkedIn (RapidAPI)" in status_by_name else "JSearch"
        if status_by_name[rapid_key_name].configured:
            try:
                host = (settings.JSEARCH_RAPIDAPI_HOST or "jsearch.p.rapidapi.com").strip()
                headers = {
                    "X-RapidAPI-Key": settings.RAPIDAPI_KEY.strip(),
                    "X-RapidAPI-Host": host,
                }
                if "linkedin-job-search-api" in host.lower():
                    li_params: Dict[str, Any] = {
                        "time_frame": "7d",
                        "limit": "25",
                        "description_format": "text",
                    }
                    if career_interests:
                        li_params["title"] = career_interests[0]
                    if preferred_locations:
                        loc0 = preferred_locations[0]
                        if loc0.lower() != "remote":
                            li_params["location"] = loc0
                    r = await client.get(
                        f"https://{host}/active-jb",
                        params=li_params,
                        headers=headers,
                    )
                    if r.status_code == 200:
                        items = r.json() if isinstance(r.json(), list) else (r.json().get("data") or [])
                        cnt = 0
                        for item in items[:25]:
                            title = str(item.get("title") or "").strip()
                            company = str(item.get("organization") or "").strip()
                            url = str(item.get("url") or "").strip()
                            if not title or not company or not url:
                                continue
                            locs = item.get("locations_derived") or item.get("locations") or []
                            loc_str = str(locs[0]) if isinstance(locs, list) and locs else (str(locs) if locs else "Not disclosed")
                            desc_parts = [
                                item.get("description_text") or "",
                                item.get("ai_requirements_summary") or "",
                                "\n".join(item.get("ai_core_responsibilities") or []) if isinstance(item.get("ai_core_responsibilities"), list) else "",
                            ]
                            desc_combined = "\n\n".join(str(p).strip() for p in desc_parts if str(p).strip())
                            work_arr = str(item.get("ai_work_arrangement") or item.get("location_type") or "")
                            emp_raw = item.get("employment_type") or item.get("ai_employment_type") or ""
                            if isinstance(emp_raw, list):
                                emp_raw = " ".join(str(x) for x in emp_raw)
                            collected.append(
                                build_normalized_job(
                                    external_id=f"linkedin-rapidapi:{item.get('id')}",
                                    title=title,
                                    company_name=company,
                                    company_logo=item.get("organization_logo"),
                                    location=loc_str,
                                    description=desc_combined,
                                    external_url=url,
                                    source="LinkedIn (RapidAPI)",
                                    raw_job_type=str(emp_raw),
                                    raw_work_mode=work_arr,
                                    is_remote="remote" in work_arr.lower() or "telecommute" in str(item.get("location_type") or "").lower(),
                                    explicit_tags=item.get("ai_key_skills") or [],
                                    min_salary=item.get("ai_salary_min_value"),
                                    max_salary=item.get("ai_salary_max_value"),
                                    currency=item.get("ai_salary_currency"),
                                    posted_at=item.get("date_posted"),
                                    expiry_date=item.get("date_valid_through"),
                                )
                            )
                            cnt += 1
                        succeeded.append(rapid_key_name)
                        status_by_name[rapid_key_name].fetched_count = cnt
                        status_by_name[rapid_key_name].message = f"Fetched {cnt} live LinkedIn listings via RapidAPI."
                    else:
                        msg = f"{rapid_key_name} HTTP {r.status_code}"
                        failed.append(msg)
                        status_by_name[rapid_key_name].status = "error"
                        status_by_name[rapid_key_name].message = msg
                else:
                    role_hint = (career_interests or ["Software Engineer", "Python Developer"])[0]
                    loc_hint = (preferred_locations or ["India"])[0]
                    query = f"{role_hint} in {loc_hint}"
                    r = await client.get(
                        f"https://{host}/search",
                        params={"query": query, "page": "1", "num_pages": "1"},
                        headers=headers,
                    )
                    if r.status_code == 200:
                        items = r.json().get("data") or []
                        cnt = 0
                        for item in items[:25]:
                            title = str(item.get("job_title") or "").strip()
                            company = str(item.get("employer_name") or "").strip()
                            url = str(item.get("job_apply_link") or item.get("job_google_link") or "").strip()
                            if not title or not company or not url:
                                continue
                            loc_parts = [item.get("job_city"), item.get("job_state"), item.get("job_country")]
                            loc_str = ", ".join(str(p) for p in loc_parts if p) or "Not disclosed"
                            collected.append(
                                build_normalized_job(
                                    external_id=f"jsearch:{item.get('job_id')}",
                                    title=title,
                                    company_name=company,
                                    company_logo=item.get("employer_logo"),
                                    location=loc_str,
                                    description=str(item.get("job_description") or ""),
                                    external_url=url,
                                    source="JSearch",
                                    raw_job_type=str(item.get("job_employment_type") or ""),
                                    is_remote=bool(item.get("job_is_remote")),
                                    explicit_tags=item.get("job_required_skills") or [],
                                    min_salary=item.get("job_min_salary"),
                                    max_salary=item.get("job_max_salary"),
                                    currency=item.get("job_salary_currency"),
                                    posted_at=item.get("job_posted_at_datetime_utc"),
                                    expiry_date=item.get("job_offer_expiration_datetime_utc"),
                                )
                            )
                            cnt += 1
                        succeeded.append(rapid_key_name)
                        status_by_name[rapid_key_name].fetched_count = cnt
                        status_by_name[rapid_key_name].message = f"Fetched {cnt} listings via RapidAPI."
                    else:
                        msg = f"{rapid_key_name} HTTP {r.status_code}"
                        failed.append(msg)
                        status_by_name[rapid_key_name].status = "error"
                        status_by_name[rapid_key_name].message = msg
            except Exception as exc:
                msg = f"{rapid_key_name} ({exc})"
                failed.append(msg)
                status_by_name[rapid_key_name].status = "error"
                status_by_name[rapid_key_name].message = msg

        # 5. Adzuna API — ONLY if ADZUNA_APP_ID & ADZUNA_APP_KEY are configured
        if status_by_name["Adzuna"].configured:
            try:
                loc_str_pref = " ".join(preferred_locations or []).lower()
                country = "de" if "germany" in loc_str_pref else "in"
                role_hint = (career_interests or ["Software Developer"])[0]
                r = await client.get(
                    f"https://api.adzuna.com/v1/api/jobs/{country}/search/1",
                    params={
                        "app_id": settings.ADZUNA_APP_ID.strip(),
                        "app_key": settings.ADZUNA_APP_KEY.strip(),
                        "results_per_page": 25,
                        "what": role_hint,
                    },
                )
                if r.status_code == 200:
                    items = r.json().get("results") or []
                    cnt = 0
                    for item in items[:25]:
                        title = str(item.get("title") or "").strip()
                        company = str((item.get("company") or {}).get("display_name") or "").strip()
                        url = str(item.get("redirect_url") or "").strip()
                        if not title or not company or not url:
                            continue
                        loc_str = str((item.get("location") or {}).get("display_name") or "Not disclosed")
                        collected.append(
                            build_normalized_job(
                                external_id=f"adzuna:{country}:{item.get('id')}",
                                title=title,
                                company_name=company,
                                location=loc_str,
                                description=str(item.get("description") or ""),
                                external_url=url,
                                source="Adzuna",
                                raw_job_type=str(item.get("contract_type") or item.get("contract_time") or ""),
                                min_salary=item.get("salary_min"),
                                max_salary=item.get("salary_max"),
                                currency="INR" if country == "in" else ("EUR" if country == "de" else "USD"),
                                posted_at=item.get("created"),
                            )
                        )
                        cnt += 1
                    succeeded.append("Adzuna")
                    status_by_name["Adzuna"].fetched_count = cnt
                    status_by_name["Adzuna"].message = f"Fetched {cnt} listings ({country.upper()})."
                else:
                    msg = f"Adzuna HTTP {r.status_code}"
                    failed.append(msg)
                    status_by_name["Adzuna"].status = "error"
                    status_by_name["Adzuna"].message = msg
            except Exception as exc:
                msg = f"Adzuna ({exc})"
                failed.append(msg)
                status_by_name["Adzuna"].status = "error"
                status_by_name["Adzuna"].message = msg

    deduped, dup_merges = deduplicate_job_listings(collected)
    return deduped, succeeded, failed, statuses, dup_merges
