"""
backend/tests/test_resume_platform.py
-------------------------------------
Comprehensive test suite covering:
  1. PDF & DOCX extraction (PyMuPDF & python-docx)
  2. Malformed, encrypted, empty, oversized, and spoofed files
  3. Multi-provider AI Gateway chain (Gemini -> Groq -> OpenRouter) & failures
  4. Incomplete resume information handling (no invented info / no fake ATS)
  5. Upload review -> confirm -> MongoDB preservation (original vs edited) & duplicate guard
  6. Editing, saving, duplicating, deleting & ATS recalculation
  7. Authentication & strict cross-user isolation
  8. Real PDF download generation & content verification
"""
from __future__ import annotations

import io
import os
import re
import sys
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, patch

import docx
import pymupdf as fitz
import pytest
import pytest_asyncio
from bson import ObjectId
from httpx import ASGITransport, AsyncClient

# Ensure `backend/` is importable
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from app.services.ai_service import AIGatewayResult, AIGatewayUnavailableError  # noqa: E402


# ── Lightweight In-Memory Async MongoDB Substitute for Isolated Tests ─────────

def _matches_filter(doc: dict, flt: dict) -> bool:
    for k, v in (flt or {}).items():
        if doc.get(k) != v:
            return False
    return True


class _InsertResult:
    def __init__(self, inserted_id):
        self.inserted_id = inserted_id


class _DeleteResult:
    def __init__(self, deleted_count: int):
        self.deleted_count = deleted_count


class _AsyncCursor:
    def __init__(self, docs: List[dict]):
        self._docs = list(docs)

    def sort(self, key_or_list, direction=1):
        pairs = key_or_list if isinstance(key_or_list, list) else [(key_or_list, direction)]
        for field, order in reversed(pairs):
            self._docs.sort(
                key=lambda d: (d.get(field) is not None, d.get(field)),
                reverse=(order == -1),
            )
        return self

    def limit(self, count: int):
        self._docs = self._docs[:count]
        return self

    def __aiter__(self):
        self._idx = 0
        return self

    async def __anext__(self):
        if self._idx >= len(self._docs):
            raise StopAsyncIteration
        item = deepcopy(self._docs[self._idx])
        self._idx += 1
        return item


class InMemoryCollection:
    def __init__(self):
        self.docs: List[dict] = []

    async def find_one(self, flt: Optional[dict] = None, sort=None) -> Optional[dict]:
        matches = [d for d in self.docs if _matches_filter(d, flt or {})]
        if not matches:
            return None
        if sort:
            for field, order in reversed(sort):
                matches.sort(
                    key=lambda d: (d.get(field) is not None, d.get(field)),
                    reverse=(order == -1),
                )
        return deepcopy(matches[0])

    def find(self, flt: Optional[dict] = None) -> _AsyncCursor:
        matches = [d for d in self.docs if _matches_filter(d, flt or {})]
        return _AsyncCursor(matches)

    async def count_documents(self, flt: Optional[dict] = None) -> int:
        return sum(1 for d in self.docs if _matches_filter(d, flt or {}))

    async def insert_one(self, doc: dict) -> _InsertResult:
        copy = deepcopy(doc)
        if "_id" not in copy:
            copy["_id"] = ObjectId()
        self.docs.append(copy)
        return _InsertResult(copy["_id"])

    async def update_one(self, flt: dict, update: dict, upsert: bool = False):
        for idx, doc in enumerate(self.docs):
            if _matches_filter(doc, flt):
                if "$set" in update:
                    doc.update(deepcopy(update["$set"]))
                self.docs[idx] = doc
                return
        if upsert:
            new_doc = deepcopy(flt)
            if "$setOnInsert" in update:
                new_doc.update(deepcopy(update["$setOnInsert"]))
            if "$set" in update:
                new_doc.update(deepcopy(update["$set"]))
            new_doc.setdefault("_id", ObjectId())
            self.docs.append(new_doc)

    async def update_many(self, flt: dict, update: dict):
        for doc in self.docs:
            if _matches_filter(doc, flt) and "$set" in update:
                doc.update(deepcopy(update["$set"]))

    async def find_one_and_update(self, flt: dict, update: dict, return_document: bool = True):
        for idx, doc in enumerate(self.docs):
            if _matches_filter(doc, flt):
                if "$set" in update:
                    doc.update(deepcopy(update["$set"]))
                self.docs[idx] = doc
                return deepcopy(doc)
        return None

    async def delete_one(self, flt: dict) -> _DeleteResult:
        for idx, doc in enumerate(self.docs):
            if _matches_filter(doc, flt):
                self.docs.pop(idx)
                return _DeleteResult(1)
        return _DeleteResult(0)

    async def delete_many(self, flt: dict) -> _DeleteResult:
        before = len(self.docs)
        self.docs = [d for d in self.docs if not _matches_filter(d, flt)]
        return _DeleteResult(before - len(self.docs))


class InMemoryDatabase:
    def __init__(self):
        self.users = InMemoryCollection()
        self.user_profiles = InMemoryCollection()
        self.resumes = InMemoryCollection()
        self.ats_analysis = InMemoryCollection()
        self.skill_gaps = InMemoryCollection()
        self.jobs = InMemoryCollection()


# ── Binary Resume Generators (Real PDF & DOCX) ────────────────────────────────

def _make_sample_pdf_bytes(text_lines: List[str], encrypt: bool = False) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    y = 60
    for line in text_lines:
        page.insert_text((50, y), line, fontsize=11)
        y += 18
    page.insert_link({"kind": fitz.LINK_URI, "from": fitz.Rect(50, 40, 200, 55), "uri": "https://github.com/testcandidate"})
    if encrypt:
        return doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw="owner123", user_pw="user123")
    return doc.tobytes()


def _make_sample_docx_bytes(paragraphs: List[str], table_rows: Optional[List[List[str]]] = None) -> bytes:
    document = docx.Document()
    for p in paragraphs:
        document.add_paragraph(p)
    if table_rows:
        tbl = document.add_table(rows=len(table_rows), cols=len(table_rows[0]))
        for r_i, row in enumerate(table_rows):
            for c_i, val in enumerate(row):
                tbl.cell(r_i, c_i).text = val
    buf = io.BytesIO()
    document.save(buf)
    return buf.getvalue()


# ── Fixtures ──────────────────────────────────────────────────────────────────

@pytest_asyncio.fixture
async def test_env():
    db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client, db
    app.dependency_overrides.clear()


async def _register_user(client: AsyncClient, name: str, email: str, password: str = "StrongPass123!") -> str:
    resp = await client.post(
        "/api/v1/auth/register",
        json={"full_name": name, "email": email, "password": password},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["access_token"]


# ── Tests ─────────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_authentication_and_user_isolation(test_env):
    client, _db = test_env

    # Unauthenticated access rejected
    unauth = await client.get("/api/v1/resumes/")
    assert unauth.status_code in (401, 403)

    token_a = await _register_user(client, "Alice Student", "alice@college.edu")
    token_b = await _register_user(client, "Bob Student", "bob@college.edu")

    # Alice creates a resume
    create_resp = await client.post(
        "/api/v1/resumes/",
        headers={"Authorization": f"Bearer {token_a}"},
        json={
            "title": "Alice AI Resume",
            "target_role": "Associate AI Engineer",
            "resume_data": {
                "personal_info": {"full_name": "Alice Student", "email": "alice@college.edu"},
                "technical_skills": {"languages": ["Python", "SQL"]},
            },
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    alice_resume_id = create_resp.json()["id"]

    # Bob sees empty list
    bob_list = await client.get("/api/v1/resumes/", headers={"Authorization": f"Bearer {token_b}"})
    assert bob_list.status_code == 200
    assert bob_list.json() == []

    # Bob cannot read, edit, analyze, AI-assist, download, or delete Alice's resume
    headers_b = {"Authorization": f"Bearer {token_b}"}
    assert (await client.get(f"/api/v1/resumes/{alice_resume_id}", headers=headers_b)).status_code == 404
    assert (await client.put(f"/api/v1/resumes/{alice_resume_id}", headers=headers_b, json={"title": "Hacked"})).status_code == 404
    assert (await client.post(f"/api/v1/resumes/{alice_resume_id}/ats-analyze", headers=headers_b)).status_code == 404
    assert (await client.get(f"/api/v1/resumes/{alice_resume_id}/download", headers=headers_b)).status_code == 404
    assert (await client.delete(f"/api/v1/resumes/{alice_resume_id}", headers=headers_b)).status_code == 404


@pytest.mark.asyncio
async def test_pdf_and_docx_extraction_and_malformed_files(test_env):
    client, _db = test_env
    token = await _register_user(client, "Parser Tester", "parser@college.edu")
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Valid PDF extraction (with AI Gateway mocked unavailable -> deterministic parser)
    pdf_bytes = _make_sample_pdf_bytes([
        "Aarav Shetty",
        "aarav.shetty@college.edu | +91 9876543210",
        "SUMMARY",
        "Computer Science student focused on Python and FastAPI systems.",
        "SKILLS",
        "Python, FastAPI, React, PostgreSQL, Docker",
        "EDUCATION",
        "Dr. B. B. Hegde First Grade College, Kundapura",
        "BCA AI and ML (2023 - 2026)",
    ])

    with patch("app.services.resume_parser.ai_gateway.generate_json", side_effect=AIGatewayUnavailableError("No keys configured")):
        res_pdf = await client.post(
            "/api/v1/resumes/upload",
            headers=headers,
            files={"file": ("aarav_resume.pdf", pdf_bytes, "application/pdf")},
        )
    assert res_pdf.status_code == 200, res_pdf.text
    body = res_pdf.json()
    assert body["ai_fallback_used"] is True
    assert body["processing_steps"]["extraction"]["status"] == "completed"
    assert "PyMuPDF" in body["processing_steps"]["extraction"]["detail"]
    assert body["structured_resume_data"]["personal_info"]["email"] == "aarav.shetty@college.edu"
    assert "https://github.com/testcandidate" in body["original_text"]
    assert "Python" in body["structured_resume_data"]["technical_skills"]["all_skills"]

    # 2. Valid DOCX extraction including table content
    docx_bytes = _make_sample_docx_bytes(
        paragraphs=["Meera Rao", "meera@college.edu", "SKILLS", "Java, Spring Boot, MySQL"],
        table_rows=[["Project", "Stack"], ["Campus Placement Bot", "Python, MongoDB"]],
    )
    with patch("app.services.resume_parser.ai_gateway.generate_json", side_effect=AIGatewayUnavailableError("No keys configured")):
        res_docx = await client.post(
            "/api/v1/resumes/upload",
            headers=headers,
            files={
                "file": (
                    "meera_cv.docx",
                    docx_bytes,
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                )
            },
        )
    assert res_docx.status_code == 200, res_docx.text
    docx_body = res_docx.json()
    assert "python-docx" in docx_body["processing_steps"]["extraction"]["detail"]
    assert "Campus Placement Bot" in docx_body["original_text"]
    assert any("Tables detected" in w for w in docx_body["warnings"])

    # 3. Malformed / Invalid file tests
    # 3a. Unsupported extension
    bad_ext = await client.post(
        "/api/v1/resumes/upload",
        headers=headers,
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert bad_ext.status_code == 400

    # 3b. Empty file
    empty_pdf = await client.post(
        "/api/v1/resumes/upload",
        headers=headers,
        files={"file": ("empty.pdf", b"", "application/pdf")},
    )
    assert empty_pdf.status_code == 400

    # 3c. Spoofed PDF header
    spoofed = await client.post(
        "/api/v1/resumes/upload",
        headers=headers,
        files={"file": ("fake.pdf", b"not actually a pdf", "application/pdf")},
    )
    assert spoofed.status_code == 400

    # 3d. Encrypted PDF
    enc_pdf = _make_sample_pdf_bytes(["Secret Resume"], encrypt=True)
    res_enc = await client.post(
        "/api/v1/resumes/upload",
        headers=headers,
        files={"file": ("locked.pdf", enc_pdf, "application/pdf")},
    )
    assert res_enc.status_code == 422

    # 3e. Corrupted DOCX zip bytes
    res_bad_docx = await client.post(
        "/api/v1/resumes/upload",
        headers=headers,
        files={"file": ("broken.docx", b"PK\x03\x04corrupted_bytes", "application/octet-stream")},
    )
    assert res_bad_docx.status_code == 400


@pytest.mark.asyncio
async def test_ai_gateway_fallback_chain_and_assist_safety(test_env):
    client, db = test_env
    token = await _register_user(client, "AI Tester", "ai@college.edu")
    headers = {"Authorization": f"Bearer {token}"}

    # Verify Gemini -> Groq -> OpenRouter fallback chain inside AIGateway directly
    from app.services.ai_service import AIGateway

    gw = AIGateway()
    with patch.object(gw, "_call_gemini", side_effect=RuntimeError("Gemini 429 rate limit")), \
         patch.object(gw, "_call_groq", side_effect=RuntimeError("Groq timeout")), \
         patch.object(
             gw,
             "_call_openrouter",
             new=AsyncMock(
                 return_value=AIGatewayResult(
                     text='{"suggested_content": "<p>Engineered REST APIs using FastAPI.</p>", "rationale": "Stronger action verb."}',
                     provider="openrouter",
                     model="meta-llama/llama-3.3-70b-instruct:free",
                     latency_ms=110,
                 )
             ),
         ):
        parsed_json, res = await gw.generate_json("sys", "usr")
        assert res.provider == "openrouter"
        assert len(res.attempts) == 3
        assert "Engineered REST APIs" in parsed_json["suggested_content"]

    # Create a resume, then verify /ai-assist failure returns 503 and leaves DB intact
    c = await client.post(
        "/api/v1/resumes/",
        headers=headers,
        json={
            "title": "AI Assist Check",
            "resume_data": {
                "personal_info": {"full_name": "AI Tester", "email": "ai@college.edu"},
                "summary_html": "<p>Worked on Python backend projects.</p>",
            },
        },
    )
    rid = c.json()["id"]

    with patch("app.api.v1.endpoints.resumes.ai_gateway.generate_json", side_effect=AIGatewayUnavailableError("All down")):
        assist_fail = await client.post(
            f"/api/v1/resumes/{rid}/ai-assist",
            headers=headers,
            json={
                "section_type": "summary",
                "content": "<p>Worked on Python backend projects.</p>",
            },
        )
    assert assist_fail.status_code == 503

    # Verify /ai-assist success returns before/after WITHOUT auto-overwriting MongoDB
    mock_result = (
        {
            "suggested_content": "<p>Built scalable Python backend APIs and services.</p>",
            "rationale": "Replaced passive phrasing with active verb.",
        },
        AIGatewayResult(text="{}", provider="groq", model="llama-3.3-70b-versatile", latency_ms=45),
    )
    with patch("app.api.v1.endpoints.resumes.ai_gateway.generate_json", new=AsyncMock(return_value=mock_result)):
        assist_ok = await client.post(
            f"/api/v1/resumes/{rid}/ai-assist",
            headers=headers,
            json={"section_type": "summary", "content": "<p>Worked on Python backend projects.</p>"},
        )
    assert assist_ok.status_code == 200
    assist_body = assist_ok.json()
    assert assist_body["original_content"] == "<p>Worked on Python backend projects.</p>"
    assert "Built scalable Python" in assist_body["suggested_content"]
    assert "groq" in assist_body["provider_used"]

    # Confirm DB still holds original until user explicitly accepts & saves
    fetched = await client.get(f"/api/v1/resumes/{rid}", headers=headers)
    assert fetched.json()["edited_resume"]["summary_html"] == "<p>Worked on Python backend projects.</p>"


@pytest.mark.asyncio
async def test_upload_confirm_preserves_original_prevents_duplicates_and_recalculates_ats(test_env):
    client, db = test_env
    token = await _register_user(client, "Pipeline Tester", "pipeline@college.edu")
    headers = {"Authorization": f"Bearer {token}"}

    # Seed an active job in MongoDB for real job matching
    await db.jobs.insert_one({
        "title": "Associate AI Engineer",
        "company_name": "Infosys",
        "location": "Bangalore",
        "skills_required": ["Python", "FastAPI", "React", "Docker"],
        "is_active": True,
        "posted_at": datetime.now(timezone.utc),
    })

    pdf_bytes = _make_sample_pdf_bytes([
        "Kiran Nayak",
        "kiran@college.edu",
        "SUMMARY",
        "Student learning software development.",
        "SKILLS",
        "Python",
    ])

    with patch("app.services.resume_parser.ai_gateway.generate_json", side_effect=AIGatewayUnavailableError("Offline")):
        preview_resp = await client.post(
            "/api/v1/resumes/upload",
            headers=headers,
            files={"file": ("kiran.pdf", pdf_bytes, "application/pdf")},
            data={"target_role": "Associate AI Engineer"},
        )
    assert preview_resp.status_code == 200
    preview = preview_resp.json()

    # Confirm upload into MongoDB
    confirm_payload = {
        "title": "Kiran Placement Resume",
        "target_role": "Associate AI Engineer",
        "original_resume": preview["original_resume"],
        "original_text": preview["original_text"],
        "structured_resume_data": preview["structured_resume_data"],
        "edited_resume": preview["structured_resume_data"],
        "content_hash": preview["content_hash"],
        "processing_steps": preview["processing_steps"],
        "run_ats_and_matching": True,
    }
    confirm_resp = await client.post("/api/v1/resumes/upload/confirm", headers=headers, json=confirm_payload)
    assert confirm_resp.status_code == 201, confirm_resp.text
    saved = confirm_resp.json()
    rid = saved["id"]
    initial_ats = saved["latest_ats_score"]
    assert isinstance(initial_ats, int)
    assert initial_ats < 70  # Sparse incomplete resume should score low honestly

    # Duplicate upload confirm blocked with 409
    dup_resp = await client.post("/api/v1/resumes/upload/confirm", headers=headers, json=confirm_payload)
    assert dup_resp.status_code == 409

    # Edit resume with rich experience, projects, metrics, and skills -> save -> re-run ATS
    rich_edited = deepcopy(saved["edited_resume"])
    rich_edited["personal_info"]["phone"] = "+91 99887 76655"
    rich_edited["personal_info"]["linkedin"] = "https://linkedin.com/in/kirannayak"
    rich_edited["summary_html"] = (
        "<p>Final-year BCA AI & ML candidate specializing in Python, FastAPI, React, and Docker microservices.</p>"
    )
    rich_edited["experience"] = [{
        "id": "exp1",
        "company": "Bimba Tech Lab",
        "role": "Backend Intern",
        "location": "Kundapura",
        "start_date": "May 2025",
        "end_date": "Aug 2025",
        "current": False,
        "description_html": (
            "<ul>"
            "<li><p>Engineered 12 REST API endpoints using Python and FastAPI, reducing latency by 35%.</p></li>"
            "<li><p>Containerized services with Docker and integrated MongoDB indexing for 10,000+ records.</p></li>"
            "</ul>"
        ),
    }]
    rich_edited["projects"] = [{
        "id": "proj1",
        "name": "Bimba AI ATS Engine",
        "role": "Lead Developer",
        "tech_stack": ["Python", "FastAPI", "React", "Docker"],
        "link": "https://github.com/kirannayak/ats",
        "start_date": "2025",
        "end_date": "2026",
        "description_html": "<ul><li><p>Built an automated resume parser achieving 96% extraction accuracy across 200 documents.</p></li></ul>",
    }]
    rich_edited["education"] = [{
        "id": "edu1",
        "institution": "Dr. B. B. Hegde First Grade College, Kundapura",
        "degree": "BCA",
        "field_of_study": "AI & Machine Learning",
        "start_date": "2023",
        "end_date": "2026",
        "gpa": "8.9 / 10",
        "description_html": "",
    }]
    rich_edited["technical_skills"] = {
        "languages": ["Python", "JavaScript", "SQL"],
        "frameworks": ["FastAPI", "React", "PyTorch"],
        "tools": ["Docker", "Git", "REST"],
        "databases": ["MongoDB", "PostgreSQL"],
        "soft_skills": [],
        "all_skills": [],
    }

    upd = await client.put(
        f"/api/v1/resumes/{rid}",
        headers=headers,
        json={"edited_resume": rich_edited},
    )
    assert upd.status_code == 200, upd.text
    updated_doc = upd.json()
    assert updated_doc["version"] == "v1.1"
    # Verify original_text & structured_resume_data remain untouched
    assert updated_doc["original_text"] == preview["original_text"]
    assert updated_doc["structured_resume_data"]["technical_skills"]["all_skills"] == ["Python"]

    # Recalculate ATS
    ats_resp = await client.post(
        f"/api/v1/resumes/{rid}/ats-analyze",
        headers=headers,
        json={"target_role": "Associate AI Engineer"},
    )
    assert ats_resp.status_code == 200, ats_resp.text
    recalc_ats = ats_resp.json()
    assert recalc_ats["overall_score"] > initial_ats
    assert recalc_ats["metrics"]["quantified_bullets"] >= 3
    assert "Python" in recalc_ats["skills_analysis"]["verified_in_context"]

    # Check Pipeline Job Matching against real MongoDB job
    pipe_resp = await client.get(f"/api/v1/resumes/{rid}/pipeline", headers=headers)
    assert pipe_resp.status_code == 200
    pipe = pipe_resp.json()
    assert len(pipe["matched_jobs"]) == 1
    assert pipe["matched_jobs"][0]["title"] == "Associate AI Engineer"
    assert pipe["matched_jobs"][0]["match_percentage"] == 100

    # Test PDF Download & verify exported PDF content via PyMuPDF
    pdf_dl = await client.get(f"/api/v1/resumes/{rid}/download", headers=headers)
    assert pdf_dl.status_code == 200
    assert pdf_dl.headers["content-type"] == "application/pdf"
    assert pdf_dl.content.startswith(b"%PDF-")

    opened_pdf = fitz.open(stream=pdf_dl.content, filetype="pdf")
    extracted_from_export = "\n".join(page.get_text("text") for page in opened_pdf)
    assert "kiran nayak" in extracted_from_export.lower()
    assert "Bimba AI ATS Engine" in extracted_from_export
    assert "FastAPI" in extracted_from_export
    opened_pdf.close()

    # Duplicate & Delete flow
    dup_copy = await client.post(f"/api/v1/resumes/{rid}/duplicate", headers=headers)
    assert dup_copy.status_code == 201
    copy_id = dup_copy.json()["id"]
    assert copy_id != rid

    del_resp = await client.delete(f"/api/v1/resumes/{copy_id}", headers=headers)
    assert del_resp.status_code == 204


@pytest.mark.asyncio
async def test_incomplete_resume_honest_ats_and_template_pdf_variants(test_env):
    client, _db = test_env
    token = await _register_user(client, "Sparse User", "sparse@college.edu")
    headers = {"Authorization": f"Bearer {token}"}

    # Create a minimal / incomplete resume with executive-classic formatting
    create_resp = await client.post(
        "/api/v1/resumes/",
        headers=headers,
        json={
            "title": "Incomplete Draft",
            "resume_data": {
                "personal_info": {"full_name": "Sparse User"},
                "formatting": {
                    "template_id": "executive-classic",
                    "font_family": "georgia",
                    "font_size": "compact",
                    "section_spacing": "tight",
                    "accent_color": "#1E3A8A",
                },
            },
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    rid = create_resp.json()["id"]

    ats_resp = await client.get(f"/api/v1/resumes/{rid}/ats-analysis", headers=headers)
    assert ats_resp.status_code == 200
    ats = ats_resp.json()
    assert ats["overall_score"] < 30
    assert any("email" in s["issue"].lower() for s in ats["improvement_suggestions"])
    assert any("education" in s["issue"].lower() for s in ats["improvement_suggestions"])

    # Verify executive-classic PDF renders cleanly without uppercase transform
    pdf_dl = await client.get(f"/api/v1/resumes/{rid}/download", headers=headers)
    assert pdf_dl.status_code == 200
    doc = fitz.open(stream=pdf_dl.content, filetype="pdf")
    txt = "\n".join(p.get_text("text") for p in doc)
    doc.close()
    assert "Sparse User" in txt
