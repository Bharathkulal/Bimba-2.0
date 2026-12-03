"""
app/services/resume_parser.py
------------------------------
Document Validation, Extraction (PyMuPDF & python-docx), Normalization,
AI Parsing (via Gemini -> Groq -> OpenRouter Gateway), and Pydantic Validation.

Strictly preserves extracted user facts and NEVER invents user information.
"""
from __future__ import annotations

import hashlib
import html
import io
import logging
import re
import unicodedata
import zipfile
from typing import Any, Dict, List, Optional, Tuple

import docx
import pymupdf as fitz  # PyMuPDF

from app.schemas.resume import (
    AchievementItem,
    CertificationItem,
    EducationItem,
    ExperienceItem,
    PersonalInfo,
    PipelineStepStatus,
    ProjectItem,
    ResumeData,
    TechnicalSkills,
)
from app.services.ai_service import AIGateway, AIGatewayUnavailableError, ai_gateway

logger = logging.getLogger(__name__)

MAX_RESUME_FILE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_EXTENSIONS = {".pdf", ".docx"}


class ResumeValidationError(Exception):
    """Raised when uploaded file type, size, or magic bytes are invalid."""


class ResumeExtractionError(Exception):
    """Raised when PDF or DOCX is corrupted, encrypted, or has no readable text."""


def validate_uploaded_file(filename: str, content_type: Optional[str], file_bytes: bytes) -> str:
    """
    Validate extension, file size, non-empty payload, and magic-byte signature.
    Returns normalized extension: 'pdf' or 'docx'.
    """
    if not filename or "." not in filename:
        raise ResumeValidationError("Filename must include a .pdf or .docx extension.")

    ext = "." + filename.rsplit(".", 1)[-1].lower().strip()
    if ext not in ALLOWED_EXTENSIONS:
        raise ResumeValidationError(f"Unsupported file type '{ext}'. Only PDF and DOCX files are accepted.")

    if not file_bytes or len(file_bytes) == 0:
        raise ResumeValidationError("Uploaded file is empty.")

    if len(file_bytes) > MAX_RESUME_FILE_BYTES:
        mb = len(file_bytes) / (1024 * 1024)
        raise ResumeValidationError(f"File size ({mb:.2f} MB) exceeds the 5 MB limit.")

    if ext == ".pdf":
        if not file_bytes[:5].startswith(b"%PDF-"):
            raise ResumeValidationError("File extension is .pdf but file header is not a valid PDF.")
        return "pdf"

    # DOCX is a ZIP container containing word/document.xml
    if not file_bytes[:4].startswith(b"PK\x03\x04"):
        raise ResumeValidationError("File extension is .docx but file header is not a valid DOCX archive.")
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
            names = set(zf.namelist())
            if "word/document.xml" not in names:
                raise ResumeValidationError("Invalid DOCX structure: missing word/document.xml.")
    except zipfile.BadZipFile as exc:
        raise ResumeValidationError("Malformed or corrupted DOCX file.") from exc

    return "docx"


def extract_text_from_pdf(file_bytes: bytes) -> Tuple[str, List[str]]:
    """
    Extract readable text and embedded hyperlinks from PDF using PyMuPDF (fitz).
    """
    warnings: List[str] = []
    try:
        doc = fitz.open(stream=file_bytes, filetype="pdf")
    except Exception as exc:
        raise ResumeExtractionError(f"Unable to open PDF document: {exc}") from exc

    try:
        if doc.is_encrypted:
            raise ResumeExtractionError(
                "This PDF is password-protected or encrypted. Please upload an unlocked PDF."
            )

        if doc.page_count == 0:
            raise ResumeExtractionError("PDF contains zero pages.")

        page_texts: List[str] = []
        discovered_links: List[str] = []

        for page_index in range(doc.page_count):
            page = doc.load_page(page_index)
            text = page.get_text("text") or ""
            if text.strip():
                page_texts.append(text)

            for link in page.get_links() or []:
                uri = link.get("uri")
                if uri and isinstance(uri, str) and uri.startswith(("http://", "https://", "mailto:")):
                    if uri not in discovered_links:
                        discovered_links.append(uri)

        combined = "\n\n".join(page_texts).strip()
        if not combined:
            raise ResumeExtractionError(
                "No selectable text could be extracted from this PDF. It appears to be a scanned image."
            )

        # Append link URIs not already visibly printed in text
        extra_links = [
            uri.replace("mailto:", "")
            for uri in discovered_links
            if uri.replace("mailto:", "") not in combined
        ]
        if extra_links:
            combined = combined + "\n\nEmbedded Links: " + " | ".join(extra_links)

        if doc.page_count > 3:
            warnings.append(f"PDF has {doc.page_count} pages; most ATS resumes perform best within 1-2 pages.")

        return combined, warnings
    finally:
        doc.close()


def extract_text_from_docx(file_bytes: bytes) -> Tuple[str, List[str]]:
    """
    Extract paragraphs, tables, and headers/footers from DOCX using python-docx.
    """
    warnings: List[str] = []
    try:
        document = docx.Document(io.BytesIO(file_bytes))
    except Exception as exc:
        raise ResumeExtractionError(f"Unable to parse DOCX document: {exc}") from exc

    lines: List[str] = []

    # Headers (candidates often place contact details here)
    for section in document.sections:
        for para in section.header.paragraphs:
            t = para.text.strip()
            if t and t not in lines:
                lines.append(t)

    # Body paragraphs
    for para in document.paragraphs:
        t = para.text.strip()
        if t:
            lines.append(t)

    # Tables (preserve row structure cleanly)
    if document.tables:
        warnings.append("Tables detected in DOCX; single-column layouts parse more reliably in ATS systems.")
        for table in document.tables:
            for row in table.rows:
                row_cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                # Deduplicate merged cells
                deduped: List[str] = []
                for c in row_cells:
                    if not deduped or deduped[-1] != c:
                        deduped.append(c)
                if deduped:
                    lines.append(" | ".join(deduped))

    combined = "\n".join(lines).strip()
    if not combined:
        raise ResumeExtractionError("No readable text found inside the DOCX document.")

    return combined, warnings


def normalize_extracted_text(raw_text: str) -> str:
    """
    Clean ligatures, invisible Unicode chars, inconsistent bullets, and excessive whitespace.
    """
    text = unicodedata.normalize("NFKC", raw_text or "")
    # Common PDF ligatures
    replacements = {
        "\ufb01": "fi",
        "\ufb02": "fl",
        "\ufb00": "ff",
        "\ufb03": "ffi",
        "\ufb04": "ffl",
        "\u00a0": " ",
        "\u200b": "",
        "\u200c": "",
        "\u200d": "",
        "\ufeff": "",
        "\r\n": "\n",
        "\r": "\n",
    }
    for src, dst in replacements.items():
        text = text.replace(src, dst)

    cleaned_lines: List[str] = []
    for line in text.split("\n"):
        # Normalize bullet glyphs at line start
        stripped = re.sub(r"^\s*[•●▪◦▸▹➢➤❖\-–—\*]+\s+", "- ", line)
        # Collapse horizontal runs of spaces/tabs
        stripped = re.sub(r"[ \t]{2,}", " ", stripped).strip()
        cleaned_lines.append(stripped)

    normalized = "\n".join(cleaned_lines)
    # Collapse 3+ consecutive newlines to 2
    normalized = re.sub(r"\n{3,}", "\n\n", normalized).strip()
    return normalized


def compute_content_hash(text_or_payload: str) -> str:
    canonical = re.sub(r"\s+", " ", (text_or_payload or "").strip().lower())
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _text_to_safe_html(text: str) -> str:
    """Convert plain bullet lines or paragraph text into clean TipTap-compatible HTML."""
    raw = (text or "").strip()
    if not raw:
        return ""
    if re.search(r"<(p|ul|ol|li|strong|em|br)\b", raw, re.IGNORECASE):
        return raw

    lines = [ln.strip() for ln in raw.split("\n") if ln.strip()]
    bullets: List[str] = []
    paragraphs: List[str] = []
    output_parts: List[str] = []

    def flush_bullets():
        nonlocal bullets
        if bullets:
            items = "".join(f"<li><p>{html.escape(b)}</p></li>" for b in bullets)
            output_parts.append(f"<ul>{items}</ul>")
            bullets = []

    for ln in lines:
        if ln.startswith("- "):
            bullets.append(ln[2:].strip())
        else:
            flush_bullets()
            paragraphs.append(ln)
            output_parts.append(f"<p>{html.escape(ln)}</p>")

    flush_bullets()
    return "".join(output_parts)


def deterministic_resume_parser(normalized_text: str) -> ResumeData:
    """
    Conservative fallback parser using regex and explicit section headings.
    Only extracts verbatim text present in `normalized_text`; NEVER invents details.
    """
    lines = [ln.strip() for ln in normalized_text.split("\n") if ln.strip()]

    # Contact extraction
    email_match = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", normalized_text)
    phone_match = re.search(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}", normalized_text)
    linkedin_match = re.search(r"https?://(?:www\.)?linkedin\.com/[^\s|,]+", normalized_text, re.IGNORECASE)
    github_match = re.search(r"https?://(?:www\.)?github\.com/[^\s|,]+", normalized_text, re.IGNORECASE)

    # Candidate name heuristic: first non-contact, short uppercase/title line
    full_name = ""
    for line in lines[:5]:
        if "@" in line or "http" in line.lower() or len(line) > 60:
            continue
        if re.match(r"^[A-Za-z][A-Za-z .'-]{1,50}$", line):
            full_name = line
            break

    # Split by recognized section headings
    heading_map = {
        "summary": re.compile(r"^(?:professional\s+)?(?:summary|profile|objective|about\s+me)$", re.I),
        "experience": re.compile(r"^(?:work\s+|professional\s+)?(?:experience|employment|internships?)$", re.I),
        "projects": re.compile(r"^(?:academic\s+|personal\s+|key\s+)?projects?$", re.I),
        "skills": re.compile(r"^(?:technical\s+)?skills(?:\s*&\s*tools)?|competencies|technologies$", re.I),
        "education": re.compile(r"^education(?:al\s+qualifications)?|academic\s+credentials?$", re.I),
        "certifications": re.compile(r"^certifications?|licenses?(?:\s*&\s*certifications?)?$", re.I),
        "achievements": re.compile(r"^achievements?|honors?|awards?$", re.I),
    }

    sections: Dict[str, List[str]] = {k: [] for k in heading_map}
    current_section: Optional[str] = None

    for line in lines:
        if line.lower().startswith("embedded links:"):
            continue
        cleaned_heading = re.sub(r"[:\-_]+$", "", line).strip()
        matched_section = None
        if len(cleaned_heading) <= 45:
            for key, pattern in heading_map.items():
                if pattern.match(cleaned_heading):
                    matched_section = key
                    break
        if matched_section:
            current_section = matched_section
            continue
        if current_section:
            sections[current_section].append(line)

    # Skills parsing
    raw_skills: List[str] = []
    for sk_line in sections["skills"]:
        if re.search(r"https?://", sk_line, re.IGNORECASE):
            continue
        # Remove category prefixes like "Languages: Python, JS"
        body = sk_line.split(":", 1)[-1] if ":" in sk_line else sk_line
        body = re.sub(r"^- ", "", body)
        for token in re.split(r"[,|•;]", body):
            tok = token.strip()
            if 1 <= len(tok) <= 40:
                raw_skills.append(tok)

    # Deduplicate skills preserving order
    seen_sk: set[str] = set()
    unique_skills: List[str] = []
    for sk in raw_skills:
        if sk.lower() not in seen_sk:
            seen_sk.add(sk.lower())
            unique_skills.append(sk)

    education_items: List[EducationItem] = []
    if sections["education"]:
        education_items.append(
            EducationItem(
                institution=sections["education"][0],
                degree=sections["education"][1] if len(sections["education"]) > 1 else "",
                description_html=_text_to_safe_html("\n".join(sections["education"][2:]))
                if len(sections["education"]) > 2
                else "",
            )
        )

    experience_items: List[ExperienceItem] = []
    if sections["experience"]:
        experience_items.append(
            ExperienceItem(
                role=sections["experience"][0],
                description_html=_text_to_safe_html("\n".join(sections["experience"][1:])),
            )
        )

    project_items: List[ProjectItem] = []
    if sections["projects"]:
        project_items.append(
            ProjectItem(
                name=sections["projects"][0],
                description_html=_text_to_safe_html("\n".join(sections["projects"][1:])),
            )
        )

    cert_items = [CertificationItem(name=ln.lstrip("- ").strip()) for ln in sections["certifications"] if ln.strip()]
    ach_items = [AchievementItem(title=ln.lstrip("- ").strip()) for ln in sections["achievements"] if ln.strip()]

    return ResumeData(
        personal_info=PersonalInfo(
            full_name=full_name,
            email=email_match.group(0) if email_match else "",
            phone=phone_match.group(0).strip() if phone_match else "",
            linkedin=linkedin_match.group(0) if linkedin_match else "",
            github=github_match.group(0) if github_match else "",
        ),
        summary_html=_text_to_safe_html("\n".join(sections["summary"])),
        education=education_items,
        experience=experience_items,
        projects=project_items,
        technical_skills=TechnicalSkills(all_skills=unique_skills),
        certifications=cert_items,
        achievements=ach_items,
    )


_AI_PARSE_SYSTEM_PROMPT = """You are an exact, zero-hallucination resume parser.
Your task is to convert extracted resume text into a strict JSON object matching the canonical schema below.

CRITICAL RULES:
1. Extract ONLY facts explicitly present in the resume text.
2. NEVER invent, guess, extrapolate, or fill in missing dates, degrees, GPAs, employers, locations, skills, or descriptions.
3. If a field is not present in the resume text, leave it as "" (string) or [] (array).
4. For `summary_html`, `description_html`, and `achievements[*].description_html`, keep the candidate's actual wording using clean HTML (`<p>` and `<ul><li><p>...</p></li></ul>` for bullets).
5. Return ONLY valid JSON with this exact top-level shape:
{
  "personal_info": {
    "full_name": "",
    "email": "",
    "phone": "",
    "location": "",
    "headline": "",
    "linkedin": "",
    "github": "",
    "portfolio": ""
  },
  "summary_html": "",
  "education": [
    {
      "institution": "",
      "degree": "",
      "field_of_study": "",
      "start_date": "",
      "end_date": "",
      "gpa": "",
      "description_html": ""
    }
  ],
  "experience": [
    {
      "company": "",
      "role": "",
      "location": "",
      "start_date": "",
      "end_date": "",
      "current": false,
      "description_html": ""
    }
  ],
  "projects": [
    {
      "name": "",
      "role": "",
      "tech_stack": [],
      "link": "",
      "start_date": "",
      "end_date": "",
      "description_html": ""
    }
  ],
  "technical_skills": {
    "languages": [],
    "frameworks": [],
    "tools": [],
    "databases": [],
    "soft_skills": [],
    "all_skills": []
  },
  "certifications": [
    {
      "name": "",
      "issuer": "",
      "issue_date": "",
      "credential_url": ""
    }
  ],
  "achievements": [
    {
      "title": "",
      "issuer": "",
      "date": "",
      "description_html": ""
    }
  ]
}"""


def _sanitize_parsed_payload(raw_json: Dict[str, Any]) -> Dict[str, Any]:
    """Ensure HTML fields are properly formatted and schema-ready before Pydantic validation."""
    data = dict(raw_json or {})
    if "summary_html" in data and isinstance(data["summary_html"], str):
        data["summary_html"] = _text_to_safe_html(data["summary_html"])
    for section_key in ("experience", "education", "projects", "achievements"):
        items = data.get(section_key)
        if isinstance(items, list):
            for item in items:
                if isinstance(item, dict) and isinstance(item.get("description_html"), str):
                    item["description_html"] = _text_to_safe_html(item["description_html"])
    return data


async def parse_resume_file_pipeline(
    filename: str,
    content_type: Optional[str],
    file_bytes: bytes,
    gateway: Optional[AIGateway] = None,
) -> Dict[str, Any]:
    """
    Runs Steps 1-6 of the Accurate Resume Pipeline:
      Upload -> Validation -> Extraction -> Normalization -> AI Parsing -> Schema Validation
    Returns structured payload ready for User Review before MongoDB storage.
    """
    gw = gateway or ai_gateway
    steps: Dict[str, PipelineStepStatus] = {}
    warnings: List[str] = []

    # Step 1 & 2: Validation
    ext = validate_uploaded_file(filename, content_type, file_bytes)
    steps["validation"] = PipelineStepStatus(
        status="completed",
        detail=f"Validated .{ext} file ({len(file_bytes)} bytes).",
    )

    # Step 3: Extraction (PyMuPDF or python-docx)
    if ext == "pdf":
        raw_text, extract_warnings = extract_text_from_pdf(file_bytes)
        extractor_name = "PyMuPDF (fitz)"
    else:
        raw_text, extract_warnings = extract_text_from_docx(file_bytes)
        extractor_name = "python-docx"
    warnings.extend(extract_warnings)
    steps["extraction"] = PipelineStepStatus(
        status="completed",
        detail=f"Extracted {len(raw_text)} characters using {extractor_name}.",
    )

    # Step 4: Normalization
    normalized_text = normalize_extracted_text(raw_text)
    content_hash = compute_content_hash(normalized_text)
    steps["normalization"] = PipelineStepStatus(
        status="completed",
        detail=f"Normalized to {len(normalized_text)} characters (SHA-256 computed).",
    )

    # Step 5: AI Parsing (Gemini -> Groq -> OpenRouter) with graceful fallback
    ai_provider_used: Optional[str] = None
    ai_fallback_used = False
    parsed_resume: Optional[ResumeData] = None

    try:
        raw_json, ai_res = await gw.generate_json(
            system_prompt=_AI_PARSE_SYSTEM_PROMPT,
            user_prompt=f"RESUME TEXT:\n\n{normalized_text[:18000]}",
        )
        sanitized = _sanitize_parsed_payload(raw_json)
        parsed_resume = ResumeData.model_validate(sanitized)
        ai_provider_used = ai_res.provider
        steps["ai_parsing"] = PipelineStepStatus(
            status="completed",
            detail=f"Structured via {ai_res.provider} ({ai_res.model}) in {ai_res.latency_ms}ms.",
        )
    except AIGatewayUnavailableError as exc:
        ai_fallback_used = True
        parsed_resume = deterministic_resume_parser(normalized_text)
        warnings.append(
            "AI Gateway providers are currently unavailable or unconfigured; "
            "deterministic parser extracted sections directly from text. Please review fields carefully."
        )
        steps["ai_parsing"] = PipelineStepStatus(
            status="fallback",
            detail=f"AI unavailable ({exc}); used deterministic regex/section parser.",
        )
    except Exception as exc:
        # AI returned malformed JSON or failed Pydantic validation -> fallback cleanly
        ai_fallback_used = True
        parsed_resume = deterministic_resume_parser(normalized_text)
        warnings.append(
            f"AI output failed strict schema validation ({exc}); fell back to deterministic parser. "
            "Please review all extracted sections carefully."
        )
        steps["ai_parsing"] = PipelineStepStatus(
            status="fallback",
            detail=f"Fallback to deterministic parser after schema mismatch: {exc}",
        )

    # Step 6: Schema Validation
    validated_resume = ResumeData.model_validate(parsed_resume.model_dump())
    steps["schema_validation"] = PipelineStepStatus(
        status="completed",
        detail="Canonical ResumeData schema validated with Pydantic v2.",
    )
    steps["user_review"] = PipelineStepStatus(
        status="pending",
        detail="Awaiting user verification before saving to MongoDB.",
    )

    return {
        "original_text": normalized_text,
        "structured_resume_data": validated_resume,
        "content_hash": content_hash,
        "ai_provider_used": ai_provider_used,
        "ai_fallback_used": ai_fallback_used,
        "warnings": warnings,
        "processing_steps": steps,
    }
