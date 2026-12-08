"""
app/services/pdf_generator.py
-----------------------------
Phase 5 Multi-Page PDF Generation Engine using ReportLab + PyMuPDF Preview Renderer.

Features:
  - 6 structurally distinct professional templates driven by `document_templates.py`
  - Automatic Unicode TTF font registration (Windows / Linux) with built-in fallback
  - Unlimited multi-page pagination (1 to 10+ pages) with KeepTogether heading protection
  - Clickable mailto: emails, LinkedIn, GitHub, Portfolio, Project & Credential links
  - Custom Page Settings, Typography, Dividers, Bullets, Hidden Sections & Page Numbers
  - Exact PNG page-by-page preview rendering via PyMuPDF (`fitz`) from generated PDF bytes
"""
from __future__ import annotations

import base64
import html
import io
import os
import re
from typing import Any, Dict, List, Optional, Tuple

import pymupdf as fitz
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.schemas.resume import ResumeData
from app.services.document_templates import get_bullet_char, resolve_effective_layout

_REGISTERED_FONT_PAIRS: Dict[str, Tuple[str, str]] = {}
_FONTS_INITIALIZED = False


def _init_unicode_fonts() -> None:
    """Register Unicode-safe system TTF font pairs once when available."""
    global _FONTS_INITIALIZED
    if _FONTS_INITIALIZED:
        return
    _FONTS_INITIALIZED = True

    font_dirs = [
        "C:/Windows/Fonts",
        "/usr/share/fonts/truetype/dejavu",
        "/usr/share/fonts/truetype/liberation",
    ]

    candidates = {
        "sans": [
            ("segoeui.ttf", "segoeuib.ttf", "BimbaSans", "BimbaSansBold"),
            ("arial.ttf", "arialbd.ttf", "BimbaSans", "BimbaSansBold"),
            ("calibri.ttf", "calibrib.ttf", "BimbaSans", "BimbaSansBold"),
            ("DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "BimbaSans", "BimbaSansBold"),
        ],
        "serif": [
            ("georgia.ttf", "georgiab.ttf", "BimbaSerif", "BimbaSerifBold"),
            ("times.ttf", "timesbd.ttf", "BimbaSerif", "BimbaSerifBold"),
            ("DejaVuSerif.ttf", "DejaVuSerif-Bold.ttf", "BimbaSerif", "BimbaSerifBold"),
        ],
        "mono": [
            ("consola.ttf", "consolab.ttf", "BimbaMono", "BimbaMonoBold"),
            ("cour.ttf", "courbd.ttf", "BimbaMono", "BimbaMonoBold"),
            ("DejaVuSansMono.ttf", "DejaVuSansMono-Bold.ttf", "BimbaMono", "BimbaMonoBold"),
        ],
    }

    for family_group, options in candidates.items():
        for reg_file, bold_file, reg_name, bold_name in options:
            found_reg = next((os.path.join(d, reg_file) for d in font_dirs if os.path.isfile(os.path.join(d, reg_file))), None)
            found_bold = next((os.path.join(d, bold_file) for d in font_dirs if os.path.isfile(os.path.join(d, bold_file))), None)
            if found_reg and found_bold:
                try:
                    pdfmetrics.registerFont(TTFont(reg_name, found_reg))
                    pdfmetrics.registerFont(TTFont(bold_name, found_bold))
                    _REGISTERED_FONT_PAIRS[family_group] = (reg_name, bold_name)
                    break
                except Exception:
                    continue


def _parse_hex_color(hex_str: str, fallback: str = "#111827") -> colors.Color:
    cleaned = (hex_str or "").strip()
    if re.match(r"^#[0-9a-fA-F]{6}$", cleaned):
        return colors.HexColor(cleaned)
    return colors.HexColor(fallback)


def _get_font_pair(font_family: str) -> Tuple[str, str]:
    _init_unicode_fonts()
    if font_family in ("georgia", "merriweather"):
        return _REGISTERED_FONT_PAIRS.get("serif", ("Times-Roman", "Times-Bold"))
    if font_family == "mono":
        return _REGISTERED_FONT_PAIRS.get("mono", ("Courier", "Courier-Bold"))
    return _REGISTERED_FONT_PAIRS.get("sans", ("Helvetica", "Helvetica-Bold"))


def _get_font_metrics(font_size: str, heading_size: str, line_spacing: str) -> Tuple[float, float, float, float]:
    body_pt = {"compact": 9.0, "standard": 9.8, "relaxed": 10.6}.get(font_size, 9.8)
    name_pt = {"compact": 16.5, "standard": 18.5, "large": 21.0}.get(heading_size, 18.5)
    sec_pt = {"compact": 10.0, "standard": 10.8, "large": 12.0}.get(heading_size, 10.8)
    lead_mult = {"compact": 1.28, "normal": 1.38, "relaxed": 1.52}.get(line_spacing, 1.38)
    leading_pt = round(body_pt * lead_mult, 2)
    return name_pt, sec_pt, body_pt, leading_pt


def _get_spacing(section_spacing: str, header_spacing: str) -> Tuple[float, float, float]:
    sec_gap = {"tight": 7.0, "normal": 11.0, "spacious": 16.0}.get(section_spacing, 11.0)
    item_gap = {"tight": 3.5, "normal": 5.5, "spacious": 8.0}.get(section_spacing, 5.5)
    head_gap = {"compact": 4.0, "normal": 7.0, "spacious": 12.0}.get(header_spacing, 7.0)
    return sec_gap, item_gap, head_gap


def _sanitize_inline_html(fragment: str) -> str:
    """Convert TipTap inline HTML cleanly to ReportLab XML markup without losing Unicode characters."""
    if not fragment:
        return ""

    text = fragment.replace("<br>", "\n").replace("<br/>", "\n").replace("<br />", "\n")
    placeholders: List[Tuple[str, str]] = []

    def _stash(tag_html: str) -> str:
        token = f"__RL_TAG_{len(placeholders)}__"
        placeholders.append((token, tag_html))
        return token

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

    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    text = html.escape(text, quote=False)

    for token, rl_tag in placeholders:
        text = text.replace(token, rl_tag)

    return text.replace("\n", "<br/>").strip()


def _html_blocks_to_flowables(
    raw_html: str,
    body_style: ParagraphStyle,
    bullet_style: ParagraphStyle,
    bullet_char: str = "•",
) -> List[Any]:
    if not raw_html or not raw_html.strip():
        return []

    flowables: List[Any] = []
    tokens = re.findall(r"(<li\b[^>]*>.*?</li>|<p\b[^>]*>.*?</p>)", raw_html, flags=re.IGNORECASE | re.DOTALL)

    if not tokens:
        cleaned = _sanitize_inline_html(raw_html)
        if cleaned:
            flowables.append(Paragraph(cleaned, body_style))
        return flowables

    b_esc = html.escape(bullet_char)
    for tok in tokens:
        if tok.lower().startswith("<li"):
            inner = re.sub(r"^<li\b[^>]*>|</li>$", "", tok, flags=re.IGNORECASE | re.DOTALL)
            cleaned = _sanitize_inline_html(inner)
            if cleaned:
                flowables.append(Paragraph(f"{b_esc}&nbsp;&nbsp;{cleaned}", bullet_style))
        else:
            inner = re.sub(r"^<p\b[^>]*>|</p>$", "", tok, flags=re.IGNORECASE | re.DOTALL)
            cleaned = _sanitize_inline_html(inner)
            if cleaned:
                flowables.append(Paragraph(cleaned, body_style))

    return flowables


def _make_clickable_contact_markup(pi) -> List[str]:
    parts: List[str] = []
    if pi.location and pi.location.strip():
        parts.append(html.escape(pi.location.strip()))
    if pi.email and pi.email.strip():
        em = html.escape(pi.email.strip())
        parts.append(f'<a href="mailto:{em}" color="#1D4ED8"><u>{em}</u></a>')
    if pi.phone and pi.phone.strip():
        parts.append(html.escape(pi.phone.strip()))
    return parts


def _make_clickable_links_markup(pi) -> List[str]:
    parts: List[str] = []
    for raw_url in (pi.linkedin, pi.github, pi.portfolio):
        if raw_url and raw_url.strip():
            u = raw_url.strip()
            href = u if u.startswith(("http://", "https://")) else f"https://{u}"
            esc_href = html.escape(href, quote=True)
            esc_lbl = html.escape(u)
            parts.append(f'<a href="{esc_href}" color="#1D4ED8"><u>{esc_lbl}</u></a>')
    return parts


class _NumberedCanvas(canvas.Canvas):
    """Two-pass canvas adding crisp Page X of Y numbering cleanly at bottom footer."""

    def __init__(self, *args, show_page_numbers: bool = True, footer_font: str = "Helvetica", footer_y: float = 20.0, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states: List[dict] = []
        self._show_nums = show_page_numbers
        self._footer_font = footer_font
        self._footer_y = footer_y

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            if self._show_nums and total_pages >= 1:
                self._draw_page_footer(total_pages)
            super().showPage()
        super().save()

    def _draw_page_footer(self, total_pages: int):
        self.saveState()
        self.setFont(self._footer_font, 8)
        self.setFillColor(colors.HexColor("#6B7280"))
        label = f"Page {self._pageNumber} of {total_pages}"
        page_w = A4[0]
        self.drawRightString(page_w - 36, self._footer_y, label)
        self.restoreState()


def generate_resume_pdf(resume_data: ResumeData) -> bytes:
    """
    Generate multi-page A4 PDF bytes from canonical ResumeData + FormattingConfig.
    Preserves ALL visible sections and custom sections without truncating text.
    """
    buf = io.BytesIO()
    layout = resolve_effective_layout(resume_data)
    fmt = resume_data.formatting
    template_id = layout["template_id"]
    font_regular, font_bold = _get_font_pair(layout["font_family"])
    name_pt, heading_pt, body_pt, leading_pt = _get_font_metrics(
        layout["font_size"], layout["heading_size"], layout["line_spacing"]
    )
    sec_gap, item_gap, head_gap = _get_spacing(layout["section_spacing"], layout["header_spacing"])
    bullet_char = get_bullet_char(layout["bullet_style"])

    accent_color = _parse_hex_color(layout["accent_color"], "#111827")
    margin_in = {"narrow": 0.45, "standard": 0.62, "wide": 0.80}.get(layout["margin_size"], 0.62)
    margin = margin_in * inch
    bottom_extra = {"compact": 0.48, "normal": 0.60, "spacious": 0.74}.get(layout["footer_spacing"], 0.60) * inch

    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=margin,
        rightMargin=margin,
        topMargin=margin * 0.82,
        bottomMargin=max(margin * 0.78, bottom_extra),
        title=resume_data.personal_info.full_name or "Resume",
    )

    styles = getSampleStyleSheet()
    header_align = TA_CENTER if layout["header_design"] == "centered" else TA_LEFT
    body_align = TA_JUSTIFY if layout["text_alignment"] == "justify" else TA_LEFT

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
        fontSize=body_pt + 0.6,
        leading=leading_pt,
        textColor=accent_color,
        alignment=header_align,
        spaceAfter=3,
    )
    contact_style = ParagraphStyle(
        "ResumeContact",
        parent=styles["Normal"],
        fontName=font_regular,
        fontSize=max(8.2, body_pt - 0.7),
        leading=leading_pt - 1,
        textColor=colors.HexColor("#4B5563"),
        alignment=header_align,
        spaceAfter=2.5,
    )
    section_title_style = ParagraphStyle(
        "SectionTitle",
        parent=styles["Normal"],
        fontName=font_bold,
        fontSize=heading_pt,
        leading=heading_pt + 3,
        textColor=accent_color if layout["heading_style"] == "accent-bar" else colors.HexColor("#111827"),
        spaceBefore=sec_gap,
        spaceAfter=2.5,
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
        fontSize=max(8.2, body_pt - 0.5),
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
        alignment=body_align,
        textColor=colors.HexColor("#1F2937"),
        spaceAfter=2,
    )
    bullet_style = ParagraphStyle(
        "ResumeBullet",
        parent=body_style,
        leftIndent=13,
        firstLineIndent=-9,
        spaceAfter=1.8,
    )

    story: List[Any] = []
    pi = resume_data.personal_info
    full_name = pi.full_name.strip() or "Candidate Name"
    contact_markup = _make_clickable_contact_markup(pi)
    links_markup = _make_clickable_links_markup(pi)

    # ── Header Design Variants (Structural Layout Diversity) ──────────────────
    if layout["header_design"] == "split":
        avail_w = A4[0] - (2 * margin)
        left_html = f"<b>{html.escape(full_name)}</b>"
        if pi.headline.strip():
            left_html += f"<br/><font color='#4B5563'>{html.escape(pi.headline.strip())}</font>"
        right_lines = []
        if contact_markup:
            right_lines.append(" • ".join(contact_markup))
        if links_markup:
            right_lines.append(" | ".join(links_markup))
        right_html = "<br/>".join(right_lines) or "&nbsp;"

        hdr_table = Table(
            [[
                Paragraph(left_html, ParagraphStyle("SplitL", parent=name_style, alignment=TA_LEFT)),
                Paragraph(right_html, ParagraphStyle("SplitR", parent=contact_style, alignment=2)),  # TA_RIGHT
            ]],
            colWidths=[avail_w * 0.54, avail_w * 0.46],
        )
        hdr_table.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ("TOPPADDING", (0, 0), (-1, -1), 0),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ]))
        story.append(hdr_table)
    else:
        display_name = full_name.upper() if template_id in ("ats-friendly", "executive-professional") else full_name
        story.append(Paragraph(html.escape(display_name), name_style))
        if pi.headline.strip():
            story.append(Paragraph(html.escape(pi.headline.strip()), headline_style))
        if contact_markup:
            story.append(Paragraph("  •  ".join(contact_markup), contact_style))
        if links_markup:
            story.append(Paragraph("  |  ".join(links_markup), contact_style))

    story.append(Spacer(1, head_gap))
    if layout["divider_style"] != "none":
        thick = 2.0 if layout["divider_style"] == "thick" else (1.1 if layout["divider_style"] == "line" else 0.5)
        story.append(HRFlowable(width="100%", thickness=thick, color=accent_color, spaceAfter=4))

    def _build_section_heading_flowables(title: str) -> List[Any]:
        formatted = title.upper() if layout["heading_style"] in ("uppercase", "accent-bar") else title.title()
        prefix = "▍ " if layout["heading_style"] == "accent-bar" else ""
        res: List[Any] = [Paragraph(f"{html.escape(prefix)}{html.escape(formatted)}", section_title_style)]
        if layout["divider_style"] in ("line", "thick"):
            div_color = accent_color if layout["divider_style"] == "thick" else colors.HexColor("#D1D5DB")
            res.append(HRFlowable(width="100%", thickness=0.9 if layout["divider_style"] == "thick" else 0.6, color=div_color, spaceAfter=4))
        elif layout["divider_style"] == "subtle":
            res.append(HRFlowable(width="35%", thickness=0.5, hAlign="LEFT", color=accent_color, spaceAfter=4))
        return res

    def _append_section_with_first_item(heading: str, item_groups: List[List[Any]]) -> None:
        """Prevent orphan headings at bottom of pages using KeepTogether on heading + first item."""
        if not item_groups:
            return
        head_flows = _build_section_heading_flowables(heading)
        story.append(KeepTogether([*head_flows, *item_groups[0]]))
        for grp in item_groups[1:]:
            if len(grp) <= 6:
                story.append(KeepTogether(grp))
            else:
                story.extend(grp)

    hidden = set(fmt.hidden_sections or [])
    order = resume_data.section_order or ["summary", "experience", "projects", "technical_skills", "education", "certifications", "achievements"]

    # ── Render Ordered Sections ───────────────────────────────────────────────
    for sec_key in order:
        if sec_key in hidden:
            continue

        if sec_key == "summary" and resume_data.summary_html.strip():
            blocks = _html_blocks_to_flowables(resume_data.summary_html, body_style, bullet_style, bullet_char)
            if blocks:
                _append_section_with_first_item("Professional Summary", [blocks])

        elif sec_key == "experience" and resume_data.experience:
            groups: List[List[Any]] = []
            for exp in resume_data.experience:
                grp: List[Any] = []
                title_line = f"{exp.role}" + (f" — {exp.company}" if exp.company else "")
                if title_line.strip():
                    grp.append(Paragraph(html.escape(title_line), item_title_style))
                date_str = " - ".join([d for d in (exp.start_date, "Present" if exp.current else exp.end_date) if d])
                meta = " • ".join([m for m in (date_str, exp.location) if m])
                if meta:
                    grp.append(Paragraph(html.escape(meta), item_sub_style))
                grp.extend(_html_blocks_to_flowables(exp.description_html, body_style, bullet_style, bullet_char))
                if grp:
                    groups.append(grp)
            _append_section_with_first_item("Experience", groups)

        elif sec_key == "projects" and resume_data.projects:
            groups = []
            for proj in resume_data.projects:
                grp = []
                header_txt = proj.name + (f" ({proj.role})" if proj.role else "")
                if header_txt.strip():
                    grp.append(Paragraph(html.escape(header_txt), item_title_style))
                meta_parts: List[str] = []
                if proj.tech_stack:
                    meta_parts.append(html.escape("Tech: " + ", ".join(proj.tech_stack)))
                date_str = " - ".join([d for d in (proj.start_date, proj.end_date) if d])
                if date_str:
                    meta_parts.append(html.escape(date_str))
                if proj.link:
                    u = proj.link.strip()
                    href = u if u.startswith(("http://", "https://")) else f"https://{u}"
                    meta_parts.append(f'<a href="{html.escape(href, quote=True)}" color="#1D4ED8"><u>{html.escape(u)}</u></a>')
                if meta_parts:
                    grp.append(Paragraph(" • ".join(meta_parts), item_sub_style))
                grp.extend(_html_blocks_to_flowables(proj.description_html, body_style, bullet_style, bullet_char))
                if grp:
                    groups.append(grp)
            _append_section_with_first_item("Projects", groups)

        elif sec_key == "technical_skills":
            ts = resume_data.technical_skills
            groups_data = [
                ("Languages", ts.languages),
                ("Frameworks & Libraries", ts.frameworks),
                ("Tools & Platforms", ts.tools),
                ("Databases", ts.databases),
                ("Soft Skills", ts.soft_skills),
                ("Additional Skills", ts.all_skills),
            ]
            populated = [(lbl, vals) for lbl, vals in groups_data if vals]
            if populated:
                skill_flows = [
                    [Paragraph(f"<b>{html.escape(lbl)}:</b> {html.escape(', '.join(vals))}", body_style)]
                    for lbl, vals in populated
                ]
                _append_section_with_first_item("Skills", skill_flows)

        elif sec_key == "education" and resume_data.education:
            groups = []
            for edu in resume_data.education:
                grp = []
                deg = " in ".join([p for p in (edu.degree, edu.field_of_study) if p])
                line = f"{deg} — {edu.institution}" if deg and edu.institution else (deg or edu.institution)
                if line.strip():
                    grp.append(Paragraph(html.escape(line), item_title_style))
                date_str = " - ".join([d for d in (edu.start_date, edu.end_date) if d])
                meta = [m for m in (date_str, f"GPA: {edu.gpa}" if edu.gpa else "") if m]
                if meta:
                    grp.append(Paragraph(html.escape(" • ".join(meta)), item_sub_style))
                grp.extend(_html_blocks_to_flowables(edu.description_html, body_style, bullet_style, bullet_char))
                if grp:
                    groups.append(grp)
            _append_section_with_first_item("Education", groups)

        elif sec_key == "certifications" and resume_data.certifications:
            groups = []
            b_esc = html.escape(bullet_char)
            for cert in resume_data.certifications:
                parts = [html.escape(p) for p in (cert.name, cert.issuer, cert.issue_date) if p]
                if cert.credential_url:
                    u = cert.credential_url.strip()
                    href = u if u.startswith(("http://", "https://")) else f"https://{u}"
                    parts.append(f'<a href="{html.escape(href, quote=True)}" color="#1D4ED8"><u>{html.escape(u)}</u></a>')
                if parts:
                    groups.append([Paragraph(f"{b_esc}&nbsp;&nbsp;{' — '.join(parts)}", bullet_style)])
            _append_section_with_first_item("Certifications", groups)

        elif sec_key == "achievements" and resume_data.achievements:
            groups = []
            for ach in resume_data.achievements:
                grp = []
                head = " — ".join([p for p in (ach.title, ach.issuer, ach.date) if p])
                if head:
                    grp.append(Paragraph(html.escape(head), item_title_style))
                grp.extend(_html_blocks_to_flowables(ach.description_html, body_style, bullet_style, bullet_char))
                if grp:
                    groups.append(grp)
            _append_section_with_first_item("Achievements", groups)

    # Custom Sections (always preserved unless explicitly hidden)
    if "custom_sections" not in hidden:
        for cs in resume_data.custom_sections:
            if cs.title.strip() or cs.content_html.strip():
                blocks = _html_blocks_to_flowables(cs.content_html, body_style, bullet_style, bullet_char)
                _append_section_with_first_item(
                    cs.title.strip() or "Additional Section",
                    [blocks] if blocks else [[]],
                )

    footer_y = {"compact": 14.0, "normal": 20.0, "spacious": 28.0}.get(layout["footer_spacing"], 20.0)
    doc.build(
        story,
        canvasmaker=lambda *args, **kw: _NumberedCanvas(
            *args,
            show_page_numbers=fmt.show_page_numbers,
            footer_font=font_regular,
            footer_y=footer_y,
            **kw,
        ),
    )
    return buf.getvalue()


def render_pdf_pages_as_png_data_uris(pdf_bytes: bytes, zoom: float = 1.4) -> Tuple[int, List[str]]:
    """
    Render every page of generated PDF bytes to crisp base64 PNG data URIs via PyMuPDF
    so the mobile/desktop live preview matches the downloaded PDF pixel-for-pixel.
    """
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        mat = fitz.Matrix(zoom, zoom)
        uris: List[str] = []
        for page in doc:
            pix = page.get_pixmap(matrix=mat, alpha=False)
            b64 = base64.b64encode(pix.tobytes("png")).decode("ascii")
            uris.append(f"data:image/png;base64,{b64}")
        return len(doc), uris
    finally:
        doc.close()
