"""
backend/tests/test_phase6_resume_quality.py
-------------------------------------------
Phase 6: Resume Module Quality Testing — fills targeted lifecycle, Unicode,
determinism, failed-save safety, and final-generation gaps using synthetic fixtures.
Never touches production MongoDB Atlas or real AI APIs.
"""
from __future__ import annotations

import io
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import fitz  # PyMuPDF
import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.resume import ResumeData  # noqa: E402
from app.services.ai_service import AIGatewayUnavailableError  # noqa: E402
from app.services.ats_scorer import analyze_resume_ats  # noqa: E402
from tests.test_phase7_e2e_and_security import FullPlatformDB  # noqa: E402
from tests.test_resume_platform import InMemoryCollection  # noqa: E402


class ResumeQualityDB(FullPlatformDB):
    def __init__(self):
        super().__init__()
        self.user_sessions = InMemoryCollection()
        self.admin_activity_logs = InMemoryCollection()
        self.admin_settings = InMemoryCollection()
        self.placement_login_activity = InMemoryCollection()
        self.devops_logs = InMemoryCollection()
        self.devops_alerts = InMemoryCollection()


def _build_3page_unicode_pdf() -> bytes:
    """Create a clean 3-page synthetic resume PDF containing Unicode & special tokens."""
    doc = fitz.open()
    pages_text = [
        (
            "Ananya Rao\n"
            "Email: ananya.rao@example.test | Phone: +91 9876543210 | Kundapura\n"
            "SUMMARY\n"
            "Full-stack BCA graduate — experienced with Python, C++, Node.js & FastAPI.\n"
            "SKILLS\n"
            "Python, FastAPI, MongoDB, C++, Node.js, React, SQL, Docker\n"
        ),
        (
            "EXPERIENCE\n"
            "Software Engineering Intern — Café Nova Tech (2025 - 2026)\n"
            "• Built REST APIs handling 10k+ requests/day with 40% lower latency.\n"
            "• Improved reporting accuracy; estimated annual savings ₹2,50,000.\n"
            "PROJECTS\n"
            "Resume Intelligence Engine — PyMuPDF, FastAPI, MongoDB\n"
            "• Extracted multi-page resumes without dropping section content.\n"
        ),
        (
            "EDUCATION\n"
            "Bachelor of Computer Applications (BCA)\n"
            "Synthetic Institute of Technology, 2023 - 2026 | CGPA: 8.9/10\n"
            "CERTIFICATIONS\n"
            "• Cloud Practitioner Foundations (2025)\n"
            "ACHIEVEMENTS\n"
            "• Winner — Regional Coding Marathon 2025\n"
        ),
    ]
    for content in pages_text:
        page = doc.new_page()
        page.insert_text((48, 60), content, fontsize=11)
    out = doc.tobytes()
    doc.close()
    return out


async def _register_user(client: AsyncClient, email: str) -> dict[str, str]:
    r = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Quality Tester", "email": email, "password": "StrongPass#2026"},
    )
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.mark.resume
@pytest.mark.integration
@pytest.mark.asyncio
async def test_complete_resume_lifecycle_preserves_original_and_handles_failed_save():
    db = ResumeQualityDB()
    app.dependency_overrides[get_database] = lambda: db
    pdf_bytes = _build_3page_unicode_pdf()

    try:
        with patch("app.api.v1.endpoints.resumes.upload_resume_asset", return_value=None), \
             patch("app.api.v1.endpoints.resumes.ai_gateway.generate_json", new=AsyncMock(side_effect=AIGatewayUnavailableError("mock offline"))):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                headers = await _register_user(client, "p6.lifecycle@example.com")

                # 1. Upload & extract 3-page Unicode PDF
                r_ext = await client.post(
                    "/api/v1/resumes/upload",
                    headers=headers,
                    files={"file": ("ananya_3page.pdf", pdf_bytes, "application/pdf")},
                )
                assert r_ext.status_code == 200
                preview = r_ext.json()
                assert "Ananya Rao" in preview["original_text"]
                assert "ananya.rao@example.test" in preview["original_text"]
                assert "C++" in preview["original_text"]
                assert "Node.js" in preview["original_text"]
                assert "Regional Coding Marathon" in preview["original_text"]

                # 2. Confirm save (creates immutable original_resume + editable edited_resume)
                r_conf = await client.post(
                    "/api/v1/resumes/upload/confirm",
                    headers=headers,
                    json={
                        "title": "Ananya Master Resume",
                        "target_role": "Backend Engineer",
                        "content_hash": preview["content_hash"],
                        "original_resume": preview["original_resume"],
                        "original_text": preview["original_text"],
                        "structured_resume_data": preview["structured_resume_data"],
                        "edited_resume": preview["structured_resume_data"],
                    },
                )
                assert r_conf.status_code == 201
                created = r_conf.json()
                rid = created["id"]
                orig_snapshot = created["original_resume"]
                orig_text_snapshot = created["original_text"]

                # 3. Edit & save updated content (custom headline + new skill + edited summary)
                updated_data = dict(created["edited_resume"])
                updated_data["personal_info"] = dict(updated_data.get("personal_info") or {})
                updated_data["personal_info"]["full_name"] = "Ananya Rao Updated"
                updated_data["summary_html"] = "<p>UNIQUE_EDITED_MARKER_2026: Built resilient Python &amp; FastAPI systems.</p>"
                updated_data["technical_skills"] = dict(updated_data.get("technical_skills") or {})
                updated_data["technical_skills"]["languages"] = list(
                    dict.fromkeys([*(updated_data["technical_skills"].get("languages") or []), "Rust"])
                )

                r_put = await client.put(
                    f"/api/v1/resumes/{rid}",
                    headers=headers,
                    json={"title": "Ananya Master Resume v2", "edited_resume": updated_data},
                )
                assert r_put.status_code == 200

                # 4. Failed save (invalid payload -> 422) MUST NOT overwrite valid saved resume
                r_bad = await client.put(
                    f"/api/v1/resumes/{rid}",
                    headers=headers,
                    json={"edited_resume": "not-a-valid-object"},
                )
                assert r_bad.status_code == 422

                # 5. Reopen & verify original immutable + edited preserved
                r_get = await client.get(f"/api/v1/resumes/{rid}", headers=headers)
                assert r_get.status_code == 200
                reopened = r_get.json()
                assert reopened["original_resume"] == orig_snapshot
                assert reopened["original_text"] == orig_text_snapshot
                assert "UNIQUE_EDITED_MARKER_2026" in reopened["edited_resume"]["summary_html"]
                assert "Rust" in (reopened["edited_resume"]["technical_skills"].get("languages") or [])

                # 6. ATS diagnostics returns valid honest 0..100 score
                r_ats = await client.post(
                    f"/api/v1/resumes/{rid}/ats-analyze",
                    headers=headers,
                    json={"target_role": "Backend Engineer"},
                )
                assert r_ats.status_code == 200
                ats = r_ats.json()
                assert 0 <= ats["overall_score"] <= 100
                assert isinstance(ats.get("category_details"), list) and len(ats["category_details"]) >= 1

                # 7. Generate final PDF + DOCX from edited_resume
                r_gen = await client.post(
                    f"/api/v1/resumes/{rid}/documents/generate",
                    headers=headers,
                    json={"formatting": {}},
                )
                assert r_gen.status_code == 201
                gen_meta = r_gen.json()
                doc_id = gen_meta["document_id"]
                assert gen_meta["pdf_size_bytes"] > 0
                assert gen_meta["docx_size_bytes"] > 0

                # 8. Verify PDF download contains edited marker (not stale original only)
                r_pdf = await client.get(
                    f"/api/v1/resumes/{rid}/documents/{doc_id}/download?format=pdf",
                    headers=headers,
                )
                assert r_pdf.status_code == 200
                gen_pdf = fitz.open(stream=r_pdf.content, filetype="pdf")
                gen_text = "\n".join(p.get_text() for p in gen_pdf)
                gen_pdf.close()
                assert "UNIQUE_EDITED_MARKER_2026" in gen_text
                assert "Ananya Rao Updated" in gen_text
    finally:
        app.dependency_overrides.clear()


@pytest.mark.resume
def test_ats_scorer_deterministic_bounds_and_empty_resume():
    # Empty resume: honest low score, no crash, missing sections flagged
    empty_res = analyze_resume_ats("res-empty", "u1", ResumeData(), target_role="Backend Engineer")
    assert 0 <= empty_res.overall_score <= 100
    assert empty_res.overall_score < 40
    assert len(empty_res.improvement_suggestions) > 0 or len(empty_res.formatting_issues) > 0 or any(
        c.score < c.max_score for c in empty_res.category_details
    )

    # Identical inputs yield identical deterministic scores
    sample = ResumeData(
        personal_info={
            "full_name": "Dev Student",
            "email": "dev@example.com",
            "phone": "+91 9000000000",
        },
        summary_html="<p>BCA graduate specializing in Python, FastAPI, MongoDB, and React web applications.</p>",
        technical_skills={"languages": ["Python", "SQL"], "frameworks": ["FastAPI", "React"], "databases": ["MongoDB"]},
        projects=[{"title": "API Hub", "description": "Built REST APIs reducing latency by 30%."}],
        education=[{"degree": "BCA", "institution": "Example College", "year": "2026"}],
    )
    run1 = analyze_resume_ats("res-det", "u1", sample, target_role="Backend Engineer", job_description="Python FastAPI Docker SQL")
    run2 = analyze_resume_ats("res-det", "u1", sample, target_role="Backend Engineer", job_description="Python FastAPI Docker SQL")
    assert run1.overall_score == run2.overall_score
    assert 0 <= run1.overall_score <= 100


@pytest.mark.resume
@pytest.mark.asyncio
async def test_corrupted_pdf_and_empty_file_rejected_cleanly():
    db = ResumeQualityDB()
    app.dependency_overrides[get_database] = lambda: db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            headers = await _register_user(client, "p6.corrupt@example.com")

            r_empty = await client.post(
                "/api/v1/resumes/extract",
                headers=headers,
                files={"file": ("empty.pdf", b"", "application/pdf")},
            )
            assert r_empty.status_code in (400, 422)

            r_corrupt = await client.post(
                "/api/v1/resumes/extract",
                headers=headers,
                files={"file": ("broken.pdf", b"%PDF-1.4 garbage not real pdf", "application/pdf")},
            )
            assert r_corrupt.status_code in (400, 422)

            r_bad_docx = await client.post(
                "/api/v1/resumes/extract",
                headers=headers,
                files={
                    "file": (
                        "broken.docx",
                        io.BytesIO(b"not a zip archive").getvalue(),
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    )
                },
            )
            assert r_bad_docx.status_code in (400, 422)
    finally:
        app.dependency_overrides.clear()
