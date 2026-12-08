"""
app/services/docx_generator.py
------------------------------
Phase 5 Real Editable Microsoft Word (.docx) Generator using `python-docx`.

Consumes the exact same `ResumeData` and `document_templates.resolve_effective_layout`
used by `pdf_generator.py` so PDF and DOCX always share one canonical content source.

Features:
  - True Word paragraphs, styled headings (`keep_with_next=True`), and bullet paragraphs
  - Clickable OpenXML `w:hyperlink` links for mailto:, LinkedIn, GitHub, Portfolio, Projects & Certs
  - A4 page setup with configurable margins, header/footer spacing, line spacing & page numbering
  - Full Unicode support and clean editability in Microsoft Word / LibreOffice Writer
"""
from __future__ import annotations

import html
import io
import re
from typing import List, Tuple

import docx
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor

from app.schemas.resume import ResumeData
from app.services.document_templates import get_bullet_char, resolve_effective_layout


def _hex_to_rgb(hex_str: str, fallback: Tuple[int, int, int] = (17, 24, 39)) -> RGBColor:
    cleaned = (hex_str or "").strip().lstrip("#")
    if re.match(r"^[0-9a-fA-F]{6}$", cleaned):
        return RGBColor(int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))
    return RGBColor(*fallback)


def _get_word_font_name(font_family: str) -> str:
    return {
        "inter": "Calibri",
        "roboto": "Arial",
        "georgia": "Georgia",
        "merriweather": "Georgia",
        "mono": "Consolas",
    }.get(font_family, "Calibri")


def _add_bottom_border(paragraph, hex_color: str = "D1D5DB", sz: str = "6") -> None:
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), sz)
    bottom.set(qn("w:space"), "2")
    bottom.set(qn("w:color"), hex_color.lstrip("#").upper())
    pBdr.append(bottom)
    pPr.append(pBdr)


def _add_hyperlink(paragraph, url: str, text: str, font_name: str, font_pt: float) -> None:
    """Insert a genuine clickable OpenXML w:hyperlink inside `paragraph`."""
    part = paragraph.part
    r_id = part.relate_to(url, docx.opc.constants.RELATIONSHIP_TYPE.HYPERLINK, is_external=True)

    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), r_id)

    new_run = OxmlElement("w:r")
    rPr = OxmlElement("w:rPr")

    rFonts = OxmlElement("w:rFonts")
    rFonts.set(qn("w:ascii"), font_name)
    rFonts.set(qn("w:hAnsi"), font_name)
    rPr.append(rFonts)

    color = OxmlElement("w:color")
    color.set(qn("w:val"), "1D4ED8")
    rPr.append(color)

    u = OxmlElement("w:u")
    u.set(qn("w:val"), "single")
    rPr.append(u)

    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), str(int(font_pt * 2)))
    rPr.append(sz)

    new_run.append(rPr)
    t = OxmlElement("w:t")
    t.text = text
    new_run.append(t)
    hyperlink.append(new_run)
    paragraph._p.append(hyperlink)


def _add_page_number_fields(paragraph, font_name: str) -> None:
    """Insert real Word PAGE / NUMPAGES fields in footer."""
    def _append_field(field_name: str):
        r1 = paragraph.add_run()
        r1.font.name = font_name
        r1.font.size = Pt(8.5)
        r1.font.color.rgb = RGBColor(107, 114, 128)
        fld1 = OxmlElement("w:fldChar")
        fld1.set(qn("w:fldCharType"), "begin")
        r1._r.append(fld1)

        r2 = paragraph.add_run()
        instr = OxmlElement("w:instrText")
        instr.set(qn("xml:space"), "preserve")
        instr.text = f" {field_name} "
        r2._r.append(instr)

        r3 = paragraph.add_run()
        fld2 = OxmlElement("w:fldChar")
        fld2.set(qn("w:fldCharType"), "separate")
        r3._r.append(fld2)

        r4 = paragraph.add_run("1")
        r4.font.name = font_name
        r4.font.size = Pt(8.5)
        r4.font.color.rgb = RGBColor(107, 114, 128)

        r5 = paragraph.add_run()
        fld3 = OxmlElement("w:fldChar")
        fld3.set(qn("w:fldCharType"), "end")
        r5._r.append(fld3)

    lbl = paragraph.add_run("Page ")
    lbl.font.name = font_name
    lbl.font.size = Pt(8.5)
    lbl.font.color.rgb = RGBColor(107, 114, 128)
    _append_field("PAGE")
    sep = paragraph.add_run(" of ")
    sep.font.name = font_name
    sep.font.size = Pt(8.5)
    sep.font.color.rgb = RGBColor(107, 114, 128)
    _append_field("NUMPAGES")


def _extract_html_blocks(raw_html: str) -> List[Tuple[bool, str]]:
    """Return list of (is_bullet, clean_plain_text) preserving all links & inline text."""
    if not raw_html or not raw_html.strip():
        return []

    tokens = re.findall(r"(<li\b[^>]*>.*?</li>|<p\b[^>]*>.*?</p>)", raw_html, flags=re.IGNORECASE | re.DOTALL)
    out: List[Tuple[bool, str]] = []

    if not tokens:
        plain = html.unescape(re.sub(r"<[^>]+>", " ", raw_html))
        plain = re.sub(r"\s+", " ", plain).strip()
        if plain:
            out.append((False, plain))
        return out

    for tok in tokens:
        is_bullet = tok.lower().startswith("<li")
        inner = re.sub(r"^<(?:li|p)\b[^>]*>|</(?:li|p)>$", "", tok, flags=re.IGNORECASE | re.DOTALL)
        inner = inner.replace("<br>", "\n").replace("<br/>", "\n").replace("<br />", "\n")
        plain = html.unescape(re.sub(r"<[^>]+>", " ", inner))
        plain = re.sub(r"[ \t]+", " ", plain).strip()
        if plain:
            out.append((is_bullet, plain))
    return out


def generate_resume_docx(resume_data: ResumeData) -> bytes:
    """
    Generate an editable A4 Microsoft Word `.docx` file from canonical ResumeData + FormattingConfig.
    """
    doc = docx.Document()
    layout = resolve_effective_layout(resume_data)
    fmt = resume_data.formatting
    template_id = layout["template_id"]
    font_name = _get_word_font_name(layout["font_family"])
    accent_rgb = _hex_to_rgb(layout["accent_color"])
    accent_hex = layout["accent_color"].lstrip("#")
    bullet_char = get_bullet_char(layout["bullet_style"])

    body_pt = {"compact": 9.5, "standard": 10.5, "relaxed": 11.2}.get(layout["font_size"], 10.5)
    name_pt = {"compact": 16.5, "standard": 18.5, "large": 21.0}.get(layout["heading_size"], 18.5)
    sec_pt = {"compact": 10.5, "standard": 11.5, "large": 12.5}.get(layout["heading_size"], 11.5)
    line_mult = {"compact": 1.12, "normal": 1.22, "relaxed": 1.35}.get(layout["line_spacing"], 1.22)
    sec_space_before = {"tight": 8, "normal": 12, "spacious": 16}.get(layout["section_spacing"], 12)
    head_space_after = {"compact": 4, "normal": 7, "spacious": 12}.get(layout["header_spacing"], 7)

    margin_in = {"narrow": 0.45, "standard": 0.65, "wide": 0.85}.get(layout["margin_size"], 0.65)
    footer_margin_in = {"compact": 0.40, "normal": 0.55, "spacious": 0.70}.get(layout["footer_spacing"], 0.55)

    # Configure A4 page & margins cleanly
    section = doc.sections[0]
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.left_margin = Inches(margin_in)
    section.right_margin = Inches(margin_in)
    section.top_margin = Inches(margin_in * 0.85)
    section.bottom_margin = Inches(max(margin_in * 0.80, footer_margin_in))

    if fmt.show_page_numbers:
        footer_p = section.footer.paragraphs[0]
        footer_p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        _add_page_number_fields(footer_p, font_name)

    normal_style = doc.styles["Normal"]
    normal_style.font.name = font_name
    normal_style.font.size = Pt(body_pt)
    normal_style.font.color.rgb = RGBColor(31, 41, 55)

    body_align = WD_ALIGN_PARAGRAPH.JUSTIFY if layout["text_alignment"] == "justify" else WD_ALIGN_PARAGRAPH.LEFT
    header_align = WD_ALIGN_PARAGRAPH.CENTER if layout["header_design"] == "centered" else WD_ALIGN_PARAGRAPH.LEFT

    # ── Header ────────────────────────────────────────────────────────────────
    pi = resume_data.personal_info
    full_name = (pi.full_name or "Candidate Name").strip()
    display_name = full_name.upper() if template_id in ("ats-friendly", "executive-professional") else full_name

    name_p = doc.add_paragraph()
    name_p.alignment = header_align
    name_p.paragraph_format.space_before = Pt(0)
    name_p.paragraph_format.space_after = Pt(2)
    name_p.paragraph_format.keep_with_next = True
    name_r = name_p.add_run(display_name)
    name_r.bold = True
    name_r.font.name = font_name
    name_r.font.size = Pt(name_pt)
    name_r.font.color.rgb = RGBColor(17, 24, 39)

    if pi.headline and pi.headline.strip():
        hl_p = doc.add_paragraph()
        hl_p.alignment = header_align
        hl_p.paragraph_format.space_before = Pt(0)
        hl_p.paragraph_format.space_after = Pt(2)
        hl_r = hl_p.add_run(pi.headline.strip())
        hl_r.font.name = font_name
        hl_r.font.size = Pt(body_pt + 0.5)
        hl_r.font.color.rgb = accent_rgb

    # Contact line with clickable mailto: link
    has_contact = any(p and p.strip() for p in (pi.location, pi.email, pi.phone))
    if has_contact:
        c_p = doc.add_paragraph()
        c_p.alignment = header_align
        c_p.paragraph_format.space_before = Pt(0)
        c_p.paragraph_format.space_after = Pt(2)
        parts_added = 0
        if pi.location and pi.location.strip():
            r = c_p.add_run(pi.location.strip())
            r.font.name = font_name
            r.font.size = Pt(body_pt - 0.8)
            r.font.color.rgb = RGBColor(75, 85, 99)
            parts_added += 1
        if pi.email and pi.email.strip():
            if parts_added:
                s = c_p.add_run("  •  ")
                s.font.size = Pt(body_pt - 0.8)
            _add_hyperlink(c_p, f"mailto:{pi.email.strip()}", pi.email.strip(), font_name, body_pt - 0.8)
            parts_added += 1
        if pi.phone and pi.phone.strip():
            if parts_added:
                s = c_p.add_run("  •  ")
                s.font.size = Pt(body_pt - 0.8)
            r = c_p.add_run(pi.phone.strip())
            r.font.name = font_name
            r.font.size = Pt(body_pt - 0.8)
            r.font.color.rgb = RGBColor(75, 85, 99)

    raw_links = [u.strip() for u in (pi.linkedin, pi.github, pi.portfolio) if u and u.strip()]
    if raw_links:
        l_p = doc.add_paragraph()
        l_p.alignment = header_align
        l_p.paragraph_format.space_before = Pt(0)
        l_p.paragraph_format.space_after = Pt(head_space_after)
        for idx, raw_u in enumerate(raw_links):
            if idx > 0:
                sep = l_p.add_run("  |  ")
                sep.font.size = Pt(body_pt - 0.8)
            href = raw_u if raw_u.startswith(("http://", "https://")) else f"https://{raw_u}"
            _add_hyperlink(l_p, href, raw_u, font_name, body_pt - 0.8)
        if layout["divider_style"] != "none":
            _add_bottom_border(l_p, accent_hex, sz="12" if layout["divider_style"] == "thick" else "6")
    elif layout["divider_style"] != "none":
        div_p = doc.add_paragraph()
        div_p.paragraph_format.space_after = Pt(head_space_after)
        _add_bottom_border(div_p, accent_hex, sz="12" if layout["divider_style"] == "thick" else "6")

    def _add_section_heading(title: str) -> None:
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(sec_space_before)
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.keep_with_next = True
        formatted = title.upper() if layout["heading_style"] in ("uppercase", "accent-bar") else title.title()
        prefix = "▍ " if layout["heading_style"] == "accent-bar" else ""
        r = p.add_run(f"{prefix}{formatted}")
        r.bold = True
        r.font.name = font_name
        r.font.size = Pt(sec_pt)
        r.font.color.rgb = accent_rgb if layout["heading_style"] == "accent-bar" else RGBColor(17, 24, 39)
        if layout["divider_style"] in ("line", "thick"):
            _add_bottom_border(p, accent_hex if layout["divider_style"] == "thick" else "D1D5DB", sz="8" if layout["divider_style"] == "thick" else "4")

    def _add_html_content(raw_html: str) -> None:
        for is_bullet, text_val in _extract_html_blocks(raw_html):
            p = doc.add_paragraph()
            p.alignment = body_align
            p.paragraph_format.line_spacing = line_mult
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(2)
            if is_bullet:
                p.paragraph_format.left_indent = Inches(0.22)
                p.paragraph_format.first_line_indent = Inches(-0.14)
                r = p.add_run(f"{bullet_char}  {text_val}")
            else:
                r = p.add_run(text_val)
            r.font.name = font_name
            r.font.size = Pt(body_pt)
            r.font.color.rgb = RGBColor(31, 41, 55)

    def _add_item_header(title: str, subtitle: str = "") -> None:
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(5)
        p.paragraph_format.space_after = Pt(1)
        p.paragraph_format.keep_with_next = True
        r = p.add_run(title)
        r.bold = True
        r.font.name = font_name
        r.font.size = Pt(body_pt + 0.3)
        r.font.color.rgb = RGBColor(17, 24, 39)
        if subtitle:
            sub_p = doc.add_paragraph()
            sub_p.paragraph_format.space_before = Pt(0)
            sub_p.paragraph_format.space_after = Pt(2)
            sub_p.paragraph_format.keep_with_next = True
            sr = sub_p.add_run(subtitle)
            sr.font.name = font_name
            sr.font.size = Pt(max(8.5, body_pt - 0.6))
            sr.font.color.rgb = RGBColor(75, 85, 99)

    # ── Render Sections in User-Configured Order ──────────────────────────────
    hidden = set(fmt.hidden_sections or [])
    order = resume_data.section_order or ["summary", "experience", "projects", "technical_skills", "education", "certifications", "achievements"]

    for sec_key in order:
        if sec_key in hidden:
            continue

        if sec_key == "summary" and resume_data.summary_html.strip():
            _add_section_heading("Professional Summary")
            _add_html_content(resume_data.summary_html)

        elif sec_key == "experience" and resume_data.experience:
            _add_section_heading("Experience")
            for exp in resume_data.experience:
                title_line = f"{exp.role}" + (f" — {exp.company}" if exp.company else "")
                date_str = " - ".join([d for d in (exp.start_date, "Present" if exp.current else exp.end_date) if d])
                meta = " • ".join([m for m in (date_str, exp.location) if m])
                _add_item_header(title_line.strip() or "Experience", meta)
                _add_html_content(exp.description_html)

        elif sec_key == "projects" and resume_data.projects:
            _add_section_heading("Projects")
            for proj in resume_data.projects:
                header_txt = proj.name + (f" ({proj.role})" if proj.role else "")
                meta_parts = []
                if proj.tech_stack:
                    meta_parts.append("Tech: " + ", ".join(proj.tech_stack))
                date_str = " - ".join([d for d in (proj.start_date, proj.end_date) if d])
                if date_str:
                    meta_parts.append(date_str)
                _add_item_header(header_txt.strip() or "Project", " • ".join(meta_parts))
                if proj.link and proj.link.strip():
                    lp = doc.add_paragraph()
                    lp.paragraph_format.space_before = Pt(0)
                    lp.paragraph_format.space_after = Pt(2)
                    u = proj.link.strip()
                    href = u if u.startswith(("http://", "https://")) else f"https://{u}"
                    _add_hyperlink(lp, href, u, font_name, max(8.5, body_pt - 0.6))
                _add_html_content(proj.description_html)

        elif sec_key == "technical_skills":
            ts = resume_data.technical_skills
            groups = [
                ("Languages", ts.languages),
                ("Frameworks & Libraries", ts.frameworks),
                ("Tools & Platforms", ts.tools),
                ("Databases", ts.databases),
                ("Soft Skills", ts.soft_skills),
                ("Additional Skills", ts.all_skills),
            ]
            populated = [(lbl, vals) for lbl, vals in groups if vals]
            if populated:
                _add_section_heading("Skills")
                for lbl, vals in populated:
                    sp = doc.add_paragraph()
                    sp.paragraph_format.line_spacing = line_mult
                    sp.paragraph_format.space_after = Pt(2)
                    rl = sp.add_run(f"{lbl}: ")
                    rl.bold = True
                    rl.font.name = font_name
                    rl.font.size = Pt(body_pt)
                    rv = sp.add_run(", ".join(vals))
                    rv.font.name = font_name
                    rv.font.size = Pt(body_pt)

        elif sec_key == "education" and resume_data.education:
            _add_section_heading("Education")
            for edu in resume_data.education:
                deg = " in ".join([p for p in (edu.degree, edu.field_of_study) if p])
                line = f"{deg} — {edu.institution}" if deg and edu.institution else (deg or edu.institution)
                date_str = " - ".join([d for d in (edu.start_date, edu.end_date) if d])
                meta = " • ".join([m for m in (date_str, f"GPA: {edu.gpa}" if edu.gpa else "") if m])
                _add_item_header(line.strip() or "Education", meta)
                _add_html_content(edu.description_html)

        elif sec_key == "certifications" and resume_data.certifications:
            _add_section_heading("Certifications")
            for cert in resume_data.certifications:
                parts = [p for p in (cert.name, cert.issuer, cert.issue_date) if p]
                if parts or cert.credential_url:
                    cp = doc.add_paragraph()
                    cp.paragraph_format.left_indent = Inches(0.22)
                    cp.paragraph_format.first_line_indent = Inches(-0.14)
                    cp.paragraph_format.space_after = Pt(2)
                    cr = cp.add_run(f"{bullet_char}  {' — '.join(parts)}")
                    cr.font.name = font_name
                    cr.font.size = Pt(body_pt)
                    if cert.credential_url and cert.credential_url.strip():
                        cp.add_run("  ")
                        u = cert.credential_url.strip()
                        href = u if u.startswith(("http://", "https://")) else f"https://{u}"
                        _add_hyperlink(cp, href, u, font_name, max(8.5, body_pt - 0.6))

        elif sec_key == "achievements" and resume_data.achievements:
            _add_section_heading("Achievements")
            for ach in resume_data.achievements:
                head = " — ".join([p for p in (ach.title, ach.issuer, ach.date) if p])
                if head:
                    _add_item_header(head)
                _add_html_content(ach.description_html)

    # Custom Sections (always preserved unless hidden)
    if "custom_sections" not in hidden:
        for cs in resume_data.custom_sections:
            if cs.title.strip() or cs.content_html.strip():
                _add_section_heading(cs.title.strip() or "Additional Section")
                _add_html_content(cs.content_html)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
