"""
app/services/document_templates.py
----------------------------------
Extensible Resume Template Registry for Phase 5 PDF & DOCX Generation.
Defines 6 structurally distinct professional templates (+ backward-compatible aliases)
consumed identically by BOTH the ReportLab PDF engine and python-docx Word engine.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List

from app.schemas.resume import DEFAULT_SECTION_ORDER, FormattingConfig, ResumeData


@dataclass(frozen=True)
class TemplateSpec:
    template_id: str
    name: str
    category: str
    description: str
    best_for: str
    ats_friendly: bool
    recommended_section_order: List[str] = field(default_factory=lambda: list(DEFAULT_SECTION_ORDER))
    default_font_family: str = "inter"
    default_accent_color: str = "#111827"
    header_design: str = "left"       # centered | left | split
    heading_style: str = "uppercase"  # uppercase | titlecase | accent-bar
    divider_style: str = "line"       # line | thick | subtle | none
    bullet_style: str = "disc"        # disc | square | hyphen | chevron
    section_spacing: str = "normal"   # tight | normal | spacious
    preview_layout: str = "classic"   # UI thumbnail identifier


TEMPLATES_LIST: List[TemplateSpec] = [
    TemplateSpec(
        template_id="professional-classic",
        name="Professional Classic",
        category="Corporate & Traditional",
        description="Traditional centered header with crisp serif typography, full horizontal rule dividers, and chronological career hierarchy.",
        best_for="Corporate roles, banking, management & traditional enterprises",
        ats_friendly=True,
        recommended_section_order=[
            "summary", "experience", "education", "technical_skills", "projects", "certifications", "achievements"
        ],
        default_font_family="georgia",
        default_accent_color="#1F2937",
        header_design="centered",
        heading_style="uppercase",
        divider_style="line",
        bullet_style="disc",
        section_spacing="normal",
        preview_layout="classic",
    ),
    TemplateSpec(
        template_id="modern-minimal",
        name="Modern Minimal",
        category="Minimal & Editorial",
        description="Asymmetric left-aligned typography with clean whitespace, subtle vertical accent bar headers, and square minimal bullets.",
        best_for="Product engineering, design-conscious teams & modern tech startups",
        ats_friendly=True,
        recommended_section_order=[
            "summary", "experience", "projects", "technical_skills", "education", "certifications", "achievements"
        ],
        default_font_family="inter",
        default_accent_color="#EA580C",
        header_design="left",
        heading_style="accent-bar",
        divider_style="subtle",
        bullet_style="square",
        section_spacing="spacious",
        preview_layout="minimal",
    ),
    TemplateSpec(
        template_id="ats-friendly",
        name="ATS Friendly",
        category="Zero-Friction Parser Standard",
        description="Strict single-column plain structure with standardized uppercase headings, zero decorative boxes, and ASCII-safe bullets.",
        best_for="High-volume automated ATS portals & large enterprise recruiting pipelines",
        ats_friendly=True,
        recommended_section_order=[
            "summary", "technical_skills", "experience", "projects", "education", "certifications", "achievements"
        ],
        default_font_family="inter",
        default_accent_color="#111827",
        header_design="left",
        heading_style="uppercase",
        divider_style="line",
        bullet_style="hyphen",
        section_spacing="normal",
        preview_layout="ats",
    ),
    TemplateSpec(
        template_id="technical-developer",
        name="Technical / Developer",
        category="Software & AI Engineering",
        description="Split developer header highlighting GitHub & portfolio links, technical stack prioritized first, chevron bullets, and project focus.",
        best_for="Software Engineers, Backend, Full-Stack, AI/ML & DevOps roles",
        ats_friendly=True,
        recommended_section_order=[
            "summary", "technical_skills", "projects", "experience", "education", "certifications", "achievements"
        ],
        default_font_family="roboto",
        default_accent_color="#0F766E",
        header_design="split",
        heading_style="uppercase",
        divider_style="thick",
        bullet_style="chevron",
        section_spacing="normal",
        preview_layout="technical",
    ),
    TemplateSpec(
        template_id="fresher-student",
        name="Fresher / Student",
        category="Campus & Early Career",
        description="Prioritizes Education, Degree/CGPA, Technical Skills, Academic Projects, and Internships right from Page 1.",
        best_for="BCA, BSc, MCA, B.Tech students, fresh graduates & campus placements",
        ats_friendly=True,
        recommended_section_order=[
            "summary", "education", "technical_skills", "projects", "experience", "certifications", "achievements"
        ],
        default_font_family="inter",
        default_accent_color="#1E3A8A",
        header_design="centered",
        heading_style="titlecase",
        divider_style="line",
        bullet_style="disc",
        section_spacing="normal",
        preview_layout="student",
    ),
    TemplateSpec(
        template_id="executive-professional",
        name="Executive Professional",
        category="Leadership & Senior",
        description="Authoritative serif hierarchy with thick top accent rule, summary & measurable achievements prioritized cleanly.",
        best_for="Senior Engineers, Team Leads, Architects & Experienced Specialists",
        ats_friendly=True,
        recommended_section_order=[
            "summary", "experience", "achievements", "technical_skills", "projects", "education", "certifications"
        ],
        default_font_family="merriweather",
        default_accent_color="#785C12",
        header_design="centered",
        heading_style="uppercase",
        divider_style="thick",
        bullet_style="disc",
        section_spacing="spacious",
        preview_layout="executive",
    ),
]

_LEGACY_ALIAS_MAP: Dict[str, str] = {
    "technical-ats": "technical-developer",
    "executive-classic": "executive-professional",
    "modern-minimal": "modern-minimal",
}

TEMPLATES_BY_ID: Dict[str, TemplateSpec] = {t.template_id: t for t in TEMPLATES_LIST}


def resolve_template_spec(template_id: str) -> TemplateSpec:
    canonical_id = _LEGACY_ALIAS_MAP.get(template_id, template_id)
    return TEMPLATES_BY_ID.get(canonical_id, TEMPLATES_BY_ID["ats-friendly"])


def get_bullet_char(bullet_style: str) -> str:
    return {
        "disc": "•",
        "square": "▪",
        "hyphen": "-",
        "chevron": "▸",
    }.get(bullet_style, "•")


def resolve_effective_layout(resume_data: ResumeData) -> Dict[str, str]:
    """
    Combine FormattingConfig with TemplateSpec defaults cleanly,
    clamping values so generated layouts never become unreadable.
    """
    fmt: FormattingConfig = resume_data.formatting
    spec = resolve_template_spec(fmt.template_id)

    return {
        "template_id": spec.template_id,
        "font_family": fmt.font_family or spec.default_font_family,
        "font_size": fmt.font_size if fmt.font_size in ("compact", "standard", "relaxed") else "standard",
        "heading_size": fmt.heading_size if fmt.heading_size in ("compact", "standard", "large") else "standard",
        "line_spacing": fmt.line_spacing if fmt.line_spacing in ("compact", "normal", "relaxed") else "normal",
        "text_alignment": fmt.text_alignment if fmt.text_alignment in ("left", "justify") else "left",
        "margin_size": fmt.margin_size if fmt.margin_size in ("narrow", "standard", "wide") else "standard",
        "header_spacing": fmt.header_spacing if fmt.header_spacing in ("compact", "normal", "spacious") else "normal",
        "footer_spacing": fmt.footer_spacing if fmt.footer_spacing in ("compact", "normal", "spacious") else "normal",
        "section_spacing": fmt.section_spacing if fmt.section_spacing in ("tight", "normal", "spacious") else spec.section_spacing,
        "accent_color": fmt.accent_color or spec.default_accent_color,
        "heading_style": fmt.heading_style or spec.heading_style,
        "divider_style": fmt.divider_style or spec.divider_style,
        "bullet_style": fmt.bullet_style or spec.bullet_style,
        "header_design": fmt.header_design or spec.header_design,
    }
