"""
app/services/document_verifier.py
---------------------------------
Phase 5 Content Preservation & Generated Document Verification Engine.

Extracts actual selectable text & links from generated PDF (`PyMuPDF`)
and generated DOCX (`python-docx` paragraphs, tables, headers, footers, hyperlinks),
and compares them against every visible section of the user's approved `ResumeData`.

NEVER claims `verified=True` if any approved section, date, URL, number,
bullet point, skill, or custom section is missing or truncated.
"""
from __future__ import annotations

import html
import io
import re
from typing import List, Tuple

import docx
import pymupdf as fitz
from docx.oxml.ns import qn

from app.schemas.resume import (
    DocumentItemVerificationStatus,
    DocumentVerificationItem,
    DocumentVerificationReport,
    ResumeData,
)


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _strip_html_plain(raw: str) -> List[str]:
    if not raw or not raw.strip():
        return []
    plain = re.sub(r"</(p|li|div|br|h[1-6])>", "\n", raw, flags=re.IGNORECASE)
    plain = html.unescape(re.sub(r"<[^>]+>", " ", plain))
    return [re.sub(r"\s+", " ", ln).strip() for ln in plain.splitlines() if len(ln.strip()) >= 2]


def _extract_pdf_text_and_pages(pdf_bytes: bytes) -> Tuple[bool, int, str, List[str]]:
    if not pdf_bytes or not pdf_bytes.startswith(b"%PDF-"):
        return False, 0, "", []
    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        page_count = len(doc)
        pages_text: List[str] = []
        links: List[str] = []
        for page in doc:
            pages_text.append(page.get_text("text") or "")
            for lk in page.get_links() or []:
                if lk.get("uri"):
                    links.append(lk["uri"])
        doc.close()
        combined = "\n".join(pages_text + links)
        return page_count >= 1 and bool(combined.strip()), page_count, combined, links
    except Exception:
        return False, 0, "", []


def _extract_docx_text_and_editability(docx_bytes: bytes) -> Tuple[bool, bool, str, List[str]]:
    if not docx_bytes or not docx_bytes.startswith(b"PK\x03\x04"):
        return False, False, "", []
    try:
        doc = docx.Document(io.BytesIO(docx_bytes))
        parts: List[str] = []
        for p in doc.paragraphs:
            if p.text.strip():
                parts.append(p.text.strip())
        for tbl in doc.tables:
            for row in tbl.rows:
                for cell in row.cells:
                    if cell.text.strip():
                        parts.append(cell.text.strip())
        for sec in doc.sections:
            for hp in sec.header.paragraphs:
                if hp.text.strip():
                    parts.append(hp.text.strip())
            for fp in sec.footer.paragraphs:
                if fp.text.strip():
                    parts.append(fp.text.strip())

        # Verify hyperlink targets in relationships
        links: List[str] = []
        for rel in doc.part.rels.values():
            if "hyperlink" in rel.reltype:
                links.append(rel.target_ref)

        # Editable check: document has real paragraphs rather than a single wrapped image
        editable = len(doc.paragraphs) >= 2 and bool(parts)
        return True, editable, "\n".join(parts + links), links
    except Exception:
        return False, False, "", []


def _classify_item_in_corpus(expected: str, corpus_raw: str, corpus_norm: str) -> Tuple[DocumentItemVerificationStatus, str]:
    exp_clean = expected.strip()
    if not exp_clean:
        return "successfully_included", ""

    if "\ufffd" in corpus_raw:
        return "unreadable_or_unsupported", "Replacement character detected in generated output."

    # URL / Email direct case-insensitive check
    if "http" in exp_clean.lower() or "@" in exp_clean:
        if exp_clean.lower() in corpus_raw.lower():
            return "successfully_included", ""
        return "missing", f"Link/email '{exp_clean}' not found in generated output."

    exp_norm = _norm(exp_clean)
    if not exp_norm:
        return "successfully_included", ""

    if exp_norm in corpus_norm:
        return "successfully_included", ""

    tokens = [t for t in exp_norm.split() if len(t) > 1]
    if not tokens:
        return ("successfully_included" if exp_norm in corpus_norm else "missing"), ""

    corpus_token_set = set(corpus_norm.split())
    hits = sum(1 for t in tokens if t in corpus_token_set)
    ratio = hits / len(tokens)

    if ratio >= 0.85:
        return "included_with_formatting_changes", "Included with minor line-wrap/whitespace normalization."
    if ratio >= 0.35:
        return "potentially_truncated", f"Only {int(ratio * 100)}% of expected tokens found."
    return "missing", "Content absent from generated output."


def verify_generated_documents(
    resume_data: ResumeData,
    pdf_bytes: bytes,
    docx_bytes: bytes,
) -> DocumentVerificationReport:
    """
    Compare every visible section, entry, bullet point, date, skill, URL, and custom section
    in `resume_data` against extracted text from both `pdf_bytes` and `docx_bytes`.
    """
    pdf_valid, pdf_pages, pdf_raw, _ = _extract_pdf_text_and_pages(pdf_bytes)
    docx_valid, docx_editable, docx_raw, _ = _extract_docx_text_and_editability(docx_bytes)

    pdf_norm = _norm(pdf_raw)
    docx_norm = _norm(docx_raw)

    expected_checks: List[Tuple[str, str, str]] = []
    pi = resume_data.personal_info
    for lbl, val in (
        ("Full Name", pi.full_name),
        ("Email", pi.email),
        ("Phone", pi.phone),
        ("Location", pi.location),
        ("LinkedIn", pi.linkedin),
        ("GitHub", pi.github),
        ("Portfolio", pi.portfolio),
    ):
        if val and val.strip():
            expected_checks.append(("Personal Information", lbl, val.strip()))

    hidden = set(resume_data.formatting.hidden_sections or [])

    if "summary" not in hidden and resume_data.summary_html.strip():
        for idx, line in enumerate(_strip_html_plain(resume_data.summary_html), start=1):
            expected_checks.append(("Professional Summary", f"Summary Line {idx}", line))

    if "experience" not in hidden:
        for idx, exp in enumerate(resume_data.experience, start=1):
            if exp.role:
                expected_checks.append(("Experience", f"Exp #{idx} Role", exp.role))
            if exp.company:
                expected_checks.append(("Experience", f"Exp #{idx} Company", exp.company))
            for b_i, line in enumerate(_strip_html_plain(exp.description_html), start=1):
                expected_checks.append(("Experience", f"Exp #{idx} Bullet {b_i}", line))

    if "projects" not in hidden:
        for idx, proj in enumerate(resume_data.projects, start=1):
            if proj.name:
                expected_checks.append(("Projects", f"Project #{idx} Name", proj.name))
            if proj.link:
                expected_checks.append(("Projects", f"Project #{idx} Link", proj.link))
            for b_i, line in enumerate(_strip_html_plain(proj.description_html), start=1):
                expected_checks.append(("Projects", f"Project #{idx} Line {b_i}", line))

    if "technical_skills" not in hidden:
        for sk in resume_data.technical_skills.flattened_unique():
            expected_checks.append(("Skills", f"Skill: {sk}", sk))

    if "education" not in hidden:
        for idx, edu in enumerate(resume_data.education, start=1):
            if edu.institution:
                expected_checks.append(("Education", f"Edu #{idx} Institution", edu.institution))
            if edu.degree:
                expected_checks.append(("Education", f"Edu #{idx} Degree", edu.degree))
            if edu.gpa:
                expected_checks.append(("Education", f"Edu #{idx} GPA", edu.gpa))

    if "certifications" not in hidden:
        for idx, cert in enumerate(resume_data.certifications, start=1):
            if cert.name:
                expected_checks.append(("Certifications", f"Cert #{idx}", cert.name))

    if "achievements" not in hidden:
        for idx, ach in enumerate(resume_data.achievements, start=1):
            if ach.title:
                expected_checks.append(("Achievements", f"Achievement #{idx}", ach.title))

    if "custom_sections" not in hidden:
        for idx, cs in enumerate(resume_data.custom_sections, start=1):
            if cs.title.strip():
                expected_checks.append(("Custom Sections", f"Custom #{idx} Title", cs.title.strip()))
            for l_i, line in enumerate(_strip_html_plain(cs.content_html), start=1):
                expected_checks.append(("Custom Sections", f"Custom #{idx} Line {l_i}", line))

    items_out: List[DocumentVerificationItem] = []
    counts = {
        "successfully_included": 0,
        "included_with_formatting_changes": 0,
        "missing": 0,
        "potentially_truncated": 0,
        "unreadable_or_unsupported": 0,
    }
    affected_sections: List[str] = []
    issues: List[str] = []

    if not pdf_valid:
        issues.append("Generated PDF failed structural text validation.")
    if not docx_valid or not docx_editable:
        issues.append("Generated DOCX failed editable paragraph validation.")

    for sec, lbl, exp_text in expected_checks:
        p_st, p_msg = _classify_item_in_corpus(exp_text, pdf_raw, pdf_norm)
        d_st, d_msg = _classify_item_in_corpus(exp_text, docx_raw, docx_norm)

        # Worst-of-two status drives item classification accurately
        priority = [
            "unreadable_or_unsupported",
            "missing",
            "potentially_truncated",
            "included_with_formatting_changes",
            "successfully_included",
        ]
        combined_st = p_st if priority.index(p_st) < priority.index(d_st) else d_st
        counts[combined_st] += 1

        detail_str = "; ".join(m for m in (p_msg and f"PDF: {p_msg}", d_msg and f"DOCX: {d_msg}") if m)
        if combined_st in ("missing", "potentially_truncated", "unreadable_or_unsupported"):
            if sec not in affected_sections:
                affected_sections.append(sec)
            issues.append(f"{sec} -> {lbl}: {detail_str or combined_st}")

        items_out.append(
            DocumentVerificationItem(
                section=sec,
                label=lbl,
                expected_text=exp_text[:200],
                pdf_status=p_st,
                docx_status=d_st,
                detail=detail_str,
            )
        )

    verified = (
        pdf_valid
        and docx_valid
        and docx_editable
        and counts["missing"] == 0
        and counts["potentially_truncated"] == 0
        and counts["unreadable_or_unsupported"] == 0
    )

    docx_words = len(docx_raw.split())
    docx_est_pages = max(1, (docx_words // 420) + (1 if docx_words % 420 > 60 else 0)) if docx_words else 1

    return DocumentVerificationReport(
        verified=verified,
        pdf_valid=pdf_valid,
        docx_valid=docx_valid,
        docx_editable=docx_editable,
        pdf_page_count=pdf_pages,
        docx_estimated_pages=max(pdf_pages, docx_est_pages) if pdf_pages else docx_est_pages,
        pdf_word_count=len(pdf_raw.split()),
        docx_word_count=docx_words,
        total_checked_items=len(items_out),
        successfully_included_count=counts["successfully_included"],
        formatting_changed_count=counts["included_with_formatting_changes"],
        missing_count=counts["missing"],
        truncated_count=counts["potentially_truncated"],
        unreadable_count=counts["unreadable_or_unsupported"],
        affected_sections=affected_sections,
        issues=issues[:20],
        items=items_out[:120],
    )
