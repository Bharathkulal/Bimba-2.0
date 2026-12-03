"""
app/services/pdf_generator.py
---------------------------
Professional PDF Generator using ReportLab.
Renders canonical ResumeData matching the selected template (`technical-ats`,
`executive-classic`, `modern-minimal`) and formatting settings so the downloaded
PDF mirrors the live React Editor preview cleanly.
"""
from __future__ import annotations

import html
import io
import re
from typing import List, Tuple

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer

from app.schemas.resume import ResumeData


def _parse_hex_color(hex_str: str, fallback: str = "#8B6914") -> colors.Color:
    cleaned = (hex_str or "").strip()
    if re.match(r"^#[0-9a-fA-F]{6}$", cleaned):
        return colors.HexColor(cleaned)
    return colors.HexColor(fallback)


def _get_font_pair(font_family: str) -> Tuple[str, str]:
    """Map UI font family choice to standard built-in ReportLab PDF fonts."""
    mapping = {
        "georgia": ("Times-Roman", "Times-Bold"),
        "merriweather": ("Times-Roman", "Times-Bold"),
        "mono": ("Courier", "Courier-Bold"),
        "inter": ("Helvetica", "Helvetica-Bold"),
        "roboto": ("Helvetica", "Helvetica-Bold"),
    }
    return mapping.get(font_family, ("Helvetica", "Helvetica-Bold"))


def _get_font_sizes(font_size: str) -> Tuple[float, float, float, float]:
    """Return (name_pt, heading_pt, body_pt, leading_pt)."""
    if font_size == "compact":
        return (17.0, 10.0, 9.0, 12.5)
    if font_size == "relaxed":
        return (20.0, 11.5, 10.5, 15.0)
    return (18.5, 10.5, 9.75, 13.5)


def _get_spacing(section_spacing: str) -> Tuple[float, float]:
    """Return (section_gap_pt, item_gap_pt)."""
    if section_spacing == "tight":
        return (7.0, 4.0)
    if section_spacing == "spacious":
        return (14.0, 8.0)
    return (10.0, 6.0)


def _sanitize_inline_html(fragment: str) -> str:
    """
    Convert TipTap inline HTML (<strong>, <em>, <u>, <a>) to ReportLab-safe XML markup,
    escaping all unsafe characters so ReportLab Paragraph never throws XML parse errors.
    """
    if not fragment:
        return ""

    # Tokenize allowed inline tags temporarily before escaping text
    text = fragment.replace("<br>", "\n").replace("<br/>", "\n").replace("<br />", "\n")

    # Normalize strong/b, em/i, u
    placeholders: List[Tuple[str, str]] = []

    def _stash(tag_html: str) -> str:
        token = f"__RL_TAG_{len(placeholders)}__"
        placeholders.append((token, tag_html))
        return token

    # Handle <a href="...">label</a>
    def _link_repl(match: re.Match) -> str:
        href = html.escape(match.group(1), quote=True)
        inner = html.escape(re.sub(r"<[^>]+>", "", html.unescape(match.group(2))))
        if href.startswith(("http://", "https://", "mailto:")):
            return _stash(f'<a href="{href}" color="#1D4ED8"><u>{inner}</u></a>')
        return inner

    text = re.sub(
        r'<a[^>]+href=["\']([^"\']+)["\'][^>]*>(.*?)</a>',
        _link_repl,
        text,
        flags=re.IGNORECASE | re.DOTALL,
    )

    tag_map = [
        (r"<\s*(?:strong|b)\b[^>]*>", "<b>"),
        (r"<\s*/\s*(?:strong|b)\s*>", "</b>"),
        (r"<\s*(?:em|i)\b[^>]*>", "<i>"),
        (r"<\s*/\s*(?:em|i)\s*>", "</i>"),
        (r"<\s*u\b[^>]*>", "<u>"),
        (r"<\s*/\s*u\s*>", "</u>"),
    ]
    for pattern, rl_tag in tag_map:
        text = re.sub(pattern, lambda _m, t=rl_tag: _stash(t), text, flags=re.IGNORECASE)

    # Strip any remaining HTML tags
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    text = html.escape(text, quote=False)

    # Restore valid ReportLab tags
    for token, rl_tag in placeholders:
        text = text.replace(token, rl_tag)

    return text.replace("\n", "<br/>").strip()


def _html_blocks_to_flowables(
    raw_html: str,
    body_style: ParagraphStyle,
    bullet_style: ParagraphStyle,
) -> List[Any]:
    """Convert TipTap HTML into ReportLab Paragraph and bullet flowables."""
    if not raw_html or not raw_html.strip():
        return []

    flowables: List[Any] = []
    # Split cleanly into <li> items and <p> blocks
    # Replace <ul>/<ol> wrappers and iterate blocks
    tokens = re.findall(r"(<li\b[^>]*>.*?</li>|<p\b[^>]*>.*?</p>)", raw_html, flags=re.IGNORECASE | re.DOTALL)

    if not tokens:
        cleaned = _sanitize_inline_html(raw_html)
        if cleaned:
            flowables.append(Paragraph(cleaned, body_style))
        return flowables

    for tok in tokens:
        if tok.lower().startswith("<li"):
            inner = re.sub(r"^<li\b[^>]*>|</li>$", "", tok, flags=re.IGNORECASE | re.DOTALL)
            cleaned = _sanitize_inline_html(inner)
            if cleaned:
                flowables.append(Paragraph(f"&bull;&nbsp;&nbsp;{cleaned}", bullet_style))
        else:
            inner = re.sub(r"^<p\b[^>]*>|</p>$", "", tok, flags=re.IGNORECASE | re.DOTALL)
            cleaned = _sanitize_inline_html(inner)
            if cleaned:
                flowables.append(Paragraph(cleaned, body_style))

    return flowables


def generate_resume_pdf(resume_data: ResumeData) -> bytes:
    """
    Render canonical ResumeData into clean A4 PDF bytes using ReportLab.
    """
    buf = io.BytesIO()
    fmt = resume_data.formatting
    template_id = fmt.template_id
    font_regular, font_bold = _get_font_pair(fmt.font_family)
    name_pt, heading_pt, body_pt, leading_pt = _get_font_sizes(fmt.font_size)
    sec_gap, item_gap = _get_spacing(fmt.section_spacing)

    # Use readable dark print-safe accent for PDF while preserving user's color choice
    accent_color = _parse_hex_color(fmt.accent_color, "#8B6914")
    if template_id == "executive-classic" and fmt.accent_color.upper() in ("#D9B43F", "#E5C34B"):
        accent_color = colors.HexColor("#785C12")

    margin = 0.55 * inch if fmt.section_spacing == "tight" else 0.65 * inch
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=margin,
        rightMargin=margin,
        topMargin=margin * 0.85,
        bottomMargin=margin * 0.85,
        title=resume_data.personal_info.full_name or "Resume",
    )

    styles = getSampleStyleSheet()
    is_centered_header = template_id in ("executive-classic", "technical-ats")
    header_align = TA_CENTER if is_centered_header else TA_LEFT

    name_style = ParagraphStyle(
        "ResumeName",
        parent=styles["Normal"],
        fontName=font_bold,
        fontSize=name_pt,
        leading=name_pt + 4,
        textColor=colors.HexColor("#111827"),
        alignment=header_align,
        spaceAfter=2,
    )
    headline_style = ParagraphStyle(
        "ResumeHeadline",
        parent=styles["Normal"],
        fontName=font_regular,
        fontSize=body_pt + 0.5,
        leading=leading_pt,
        textColor=accent_color,
        alignment=header_align,
        spaceAfter=3,
    )
    contact_style = ParagraphStyle(
        "ResumeContact",
        parent=styles["Normal"],
        fontName=font_regular,
        fontSize=body_pt - 0.8,
        leading=leading_pt - 1,
        textColor=colors.HexColor("#4B5563"),
        alignment=header_align,
        spaceAfter=4,
    )
    section_title_style = ParagraphStyle(
        "SectionTitle",
        parent=styles["Normal"],
        fontName=font_bold,
        fontSize=heading_pt,
        leading=heading_pt + 3,
        textColor=colors.HexColor("#111827") if template_id != "modern-minimal" else accent_color,
        spaceBefore=sec_gap,
        spaceAfter=3,
    )
    item_title_style = ParagraphStyle(
        "ItemTitle",
        parent=styles["Normal"],
        fontName=font_bold,
        fontSize=body_pt + 0.3,
        leading=leading_pt,
        textColor=colors.HexColor("#111827"),
        spaceBefore=item_gap,
        spaceAfter=1,
    )
    item_sub_style = ParagraphStyle(
        "ItemSub",
        parent=styles["Normal"],
        fontName=font_regular,
        fontSize=body_pt - 0.5,
        leading=leading_pt - 1,
        textColor=colors.HexColor("#4B5563"),
        spaceAfter=2,
    )
    body_style = ParagraphStyle(
        "ResumeBody",
        parent=styles["Normal"],
        fontName=font_regular,
        fontSize=body_pt,
        leading=leading_pt,
        textColor=colors.HexColor("#1F2937"),
        spaceAfter=2,
    )
    bullet_style = ParagraphStyle(
        "ResumeBullet",
        parent=body_style,
        leftIndent=12,
        firstLineIndent=-8,
        spaceAfter=1.5,
    )

    story: List[Any] = []

    # ── Header ────────────────────────────────────────────────────────────────
    pi = resume_data.personal_info
    full_name = pi.full_name.strip() or "Candidate Name"
    story.append(Paragraph(html.escape(full_name.upper() if template_id == "technical-ats" else full_name), name_style))
    if pi.headline.strip():
        story.append(Paragraph(html.escape(pi.headline.strip()), headline_style))

    contact_parts = [p.strip() for p in (pi.location, pi.email, pi.phone) if p and p.strip()]
    if contact_parts:
        story.append(Paragraph(html.escape("  •  ".join(contact_parts)), contact_style))

    link_parts = [p.strip() for p in (pi.linkedin, pi.github, pi.portfolio) if p and p.strip()]
    if link_parts:
        story.append(Paragraph(html.escape("  |  ".join(link_parts)), contact_style))

    story.append(Spacer(1, 3))
    story.append(HRFlowable(width="100%", thickness=1.2 if template_id != "modern-minimal" else 0.75, color=accent_color))

    def add_section_header(title: str):
        story.append(Paragraph(html.escape(title.upper()), section_title_style))
        if template_id != "modern-minimal":
            story.append(HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#D1D5DB"), spaceAfter=4))

    # ── Ordered Sections ──────────────────────────────────────────────────────
    for sec_key in resume_data.section_order:
        if sec_key == "summary" and resume_data.summary_html.strip():
            blocks = _html_blocks_to_flowables(resume_data.summary_html, body_style, bullet_style)
            if blocks:
                add_section_header("Professional Summary")
                story.extend(blocks)

        elif sec_key == "experience" and resume_data.experience:
            add_section_header("Experience")
            for exp in resume_data.experience:
                title_line = f"{exp.role}" + (f" — {exp.company}" if exp.company else "")
                if title_line.strip():
                    story.append(Paragraph(html.escape(title_line), item_title_style))
                date_str = " - ".join([d for d in (exp.start_date, "Present" if exp.current else exp.end_date) if d])
                meta = " • ".join([m for m in (date_str, exp.location) if m])
                if meta:
                    story.append(Paragraph(html.escape(meta), item_sub_style))
                story.extend(_html_blocks_to_flowables(exp.description_html, body_style, bullet_style))

        elif sec_key == "projects" and resume_data.projects:
            add_section_header("Projects")
            for proj in resume_data.projects:
                header_txt = proj.name + (f" ({proj.role})" if proj.role else "")
                if header_txt.strip():
                    story.append(Paragraph(html.escape(header_txt), item_title_style))
                meta_parts = []
                if proj.tech_stack:
                    meta_parts.append("Tech: " + ", ".join(proj.tech_stack))
                date_str = " - ".join([d for d in (proj.start_date, proj.end_date) if d])
                if date_str:
                    meta_parts.append(date_str)
                if proj.link:
                    meta_parts.append(proj.link)
                if meta_parts:
                    story.append(Paragraph(html.escape(" • ".join(meta_parts)), item_sub_style))
                story.extend(_html_blocks_to_flowables(proj.description_html, body_style, bullet_style))

        elif sec_key == "technical_skills":
            ts = resume_data.technical_skills
            groups = [
                ("Languages", ts.languages),
                ("Frameworks & Libraries", ts.frameworks),
                ("Tools & Platforms", ts.tools),
                ("Databases", ts.databases),
                ("Soft Skills", ts.soft_skills),
                ("Core Competencies", ts.all_skills),
            ]
            populated = [(lbl, vals) for lbl, vals in groups if vals]
            if populated:
                add_section_header("Technical Skills")
                for lbl, vals in populated:
                    story.append(
                        Paragraph(f"<b>{html.escape(lbl)}:</b> {html.escape(', '.join(vals))}", body_style)
                    )

        elif sec_key == "education" and resume_data.education:
            add_section_header("Education")
            for edu in resume_data.education:
                deg = " in ".join([p for p in (edu.degree, edu.field_of_study) if p])
                line = f"{deg} — {edu.institution}" if deg and edu.institution else (deg or edu.institution)
                if line.strip():
                    story.append(Paragraph(html.escape(line), item_title_style))
                date_str = " - ".join([d for d in (edu.start_date, edu.end_date) if d])
                meta = [m for m in (date_str, f"GPA: {edu.gpa}" if edu.gpa else "") if m]
                if meta:
                    story.append(Paragraph(html.escape(" • ".join(meta)), item_sub_style))
                story.extend(_html_blocks_to_flowables(edu.description_html, body_style, bullet_style))

        elif sec_key == "certifications" and resume_data.certifications:
            add_section_header("Certifications")
            for cert in resume_data.certifications:
                parts = [p for p in (cert.name, cert.issuer, cert.issue_date) if p]
                if parts:
                    story.append(Paragraph(f"&bull;&nbsp;&nbsp;{html.escape(' — '.join(parts))}", bullet_style))

        elif sec_key == "achievements" and resume_data.achievements:
            add_section_header("Achievements")
            for ach in resume_data.achievements:
                head = " — ".join([p for p in (ach.title, ach.issuer, ach.date) if p])
                if head:
                    story.append(Paragraph(html.escape(head), item_title_style))
                story.extend(_html_blocks_to_flowables(ach.description_html, body_style, bullet_style))

    # Custom Sections (if any)
    for cs in resume_data.custom_sections:
        if cs.title.strip() or cs.content_html.strip():
            add_section_header(cs.title.strip() or "Additional Section")
            story.extend(_html_blocks_to_flowables(cs.content_html, body_style, bullet_style))

    doc.build(story)
    return buf.getvalue()
