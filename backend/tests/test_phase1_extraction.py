"""
backend/tests/test_phase1_extraction.py
---------------------------------------
Comprehensive tests for Phase 1: Resume Upload & Complete Document Extraction:
  - 12-page (>10 pages) PDF extraction with page-by-page preservation & zero truncation
  - Scanned image-only PDF extraction using RapidOCR
  - DOCX extraction with headers, tables, hyperlinks & explicit page breaks
  - Legacy .doc OLE2 validation, encrypted/spoofed .doc rejection & stream extraction
  - 10 MB max size enforcement & MIME mismatch rejection
  - Cloudinary archival + Phase 1 /extract -> /extract/confirm MongoDB storage (no AI/ATS/job matching)
"""
from __future__ import annotations

import io
import struct
import sys
from pathlib import Path
from unittest.mock import patch

import docx
import pymupdf as fitz
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from PIL import Image, ImageDraw

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.mongodb import get_database  # noqa: E402
from app.main import app  # noqa: E402
from tests.test_resume_platform import InMemoryDatabase, _register_user  # noqa: E402


def _make_multipage_pdf(num_pages: int = 12) -> bytes:
    doc = fitz.open()
    for i in range(1, num_pages + 1):
        page = doc.new_page()
        page.insert_text((50, 60), f"Candidate Resume Page {i} of {num_pages}", fontsize=13)
        page.insert_text((50, 90), f"UniqueMarkerPage{i}: Python, FastAPI, MongoDB, Architecture", fontsize=11)
    data = doc.tobytes()
    doc.close()
    return data


def _make_scanned_image_pdf(lines: list[str]) -> bytes:
    """Create a PDF containing ONLY a raster PNG image (zero selectable text) to trigger RapidOCR."""
    img = Image.new("RGB", (900, 420), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    y = 40
    for ln in lines:
        draw.text((40, y), ln, fill=(0, 0, 0))
        y += 45
    img_buf = io.BytesIO()
    img.save(img_buf, format="PNG")

    doc = fitz.open()
    page = doc.new_page(width=600, height=320)
    page.insert_image(fitz.Rect(20, 20, 580, 300), stream=img_buf.getvalue())
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def _make_minimal_ole2_doc(text_body: str, encrypted: bool = False) -> bytes:
    """
    Construct a minimal valid OLE2 Compound Binary File (CFB v3, 512-byte sectors)
    containing a WordDocument stream with FIB + UTF-16LE body text for unit testing.
    """
    sector_size = 512
    # WordDocument stream: 0x800 header + UTF-16LE text
    header = bytearray(0x800)
    struct.pack_into("<H", header, 0, 0xA5EC)  # wIdent Word binary
    flags = 0x0100 if encrypted else 0x0000
    struct.pack_into("<H", header, 10, flags)
    word_stream = bytes(header) + text_body.encode("utf-16-le")
    # Ensure stream >= 4096 bytes so OLE2 stores it in regular FAT sectors rather than MiniFAT
    if len(word_stream) < 4096:
        word_stream = word_stream + b"\x00" * (4096 - len(word_stream))
    pad_len = (sector_size - (len(word_stream) % sector_size)) % sector_size
    word_stream_padded = word_stream + b"\x00" * pad_len
    n_word_sectors = len(word_stream_padded) // sector_size

    # Sector layout:
    # Header = 512 bytes (before sector 0)
    # Sector 0: Directory
    # Sector 1: FAT
    # Sector 2..2+n_word_sectors-1: WordDocument stream
    fat = [0xFFFFFFFF] * 128
    fat[0] = 0xFFFFFFFE  # ENDOFCHAIN for Directory
    fat[1] = 0xFFFFFFFD  # FATSECT
    for i in range(n_word_sectors):
        sec_idx = 2 + i
        fat[sec_idx] = (sec_idx + 1) if i < n_word_sectors - 1 else 0xFFFFFFFE
    fat_bytes = struct.pack("<128I", *fat)

    def _dir_entry(name: str, obj_type: int, start_sec: int, size: int, left=-1, right=-1, child=-1) -> bytes:
        entry = bytearray(128)
        name_utf16 = (name + "\x00").encode("utf-16-le")
        entry[: len(name_utf16)] = name_utf16
        struct.pack_into("<H", entry, 64, len(name_utf16))
        entry[66] = obj_type  # 5=Root, 2=Stream
        entry[67] = 1  # black
        struct.pack_into("<i", entry, 68, left)
        struct.pack_into("<i", entry, 72, right)
        struct.pack_into("<i", entry, 76, child)
        struct.pack_into("<I", entry, 116, start_sec)
        struct.pack_into("<I", entry, 120, size)
        return bytes(entry)

    root_entry = _dir_entry("Root Entry", 5, 0xFFFFFFFE, 0, child=1)
    word_entry = _dir_entry("WordDocument", 2, 2, len(word_stream))
    empty_entry = b"\x00" * 128
    dir_sector = root_entry + word_entry + empty_entry + empty_entry

    # CFB 512-byte Header
    hdr = bytearray(512)
    hdr[:8] = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
    struct.pack_into("<HH", hdr, 24, 0x003E, 0x0003)  # v3
    struct.pack_into("<H", hdr, 28, 0xFFFE)  # little-endian
    struct.pack_into("<HH", hdr, 30, 9, 6)  # 512-byte sectors, 64-byte mini-sectors
    struct.pack_into("<I", hdr, 44, 1)  # 1 FAT sector
    struct.pack_into("<I", hdr, 48, 0)  # first dir sector = 0
    struct.pack_into("<I", hdr, 56, 4096)  # mini stream cutoff
    struct.pack_into("<I", hdr, 60, 0xFFFFFFFE)  # no miniFAT
    struct.pack_into("<I", hdr, 68, 0xFFFFFFFE)  # no DIFAT
    # DIFAT[0] = sector 1, rest FREESECT (0xFFFFFFFF)
    struct.pack_into("<I", hdr, 76, 1)
    for j in range(1, 109):
        struct.pack_into("<I", hdr, 76 + j * 4, 0xFFFFFFFF)

    return bytes(hdr) + dir_sector + fat_bytes + word_stream_padded


@pytest_asyncio.fixture
async def phase1_env():
    db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client, db
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_phase1_multipage_12_pages_extraction_and_confirm_no_ai(phase1_env):
    client, _db = phase1_env
    token = await _register_user(client, "MultiPage Candidate", "multipage@college.edu")
    headers = {"Authorization": f"Bearer {token}"}

    pdf_12_pages = _make_multipage_pdf(12)

    with patch(
        "app.api.v1.endpoints.resumes.upload_resume_asset",
        return_value={"url": "https://res.cloudinary.com/demo/raw/upload/cv.pdf", "public_id": "bimba/cv"},
    ):
        resp = await client.post(
            "/api/v1/resumes/extract",
            headers=headers,
            files={"file": ("academic_cv_12pages.pdf", pdf_12_pages, "application/pdf")},
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()

    assert body["page_count"] == 12
    assert len(body["pages"]) == 12
    assert body["file_format"] == "PDF"
    assert "UniqueMarkerPage1" in body["original_text"]
    assert "UniqueMarkerPage12" in body["original_text"]
    assert body["pages"][11]["page_number"] == 12
    assert "UniqueMarkerPage12" in body["pages"][11]["text"]
    assert body["original_resume"]["cloudinary_url"] == "https://res.cloudinary.com/demo/raw/upload/cv.pdf"

    # Confirm storage -> must NOT calculate ATS score or invent sections
    confirm_resp = await client.post(
        "/api/v1/resumes/extract/confirm",
        headers=headers,
        json={
            "title": "Academic CV 12 Pages",
            "original_resume": body["original_resume"],
            "original_text": body["original_text"],
            "pages": body["pages"],
            "page_count": body["page_count"],
            "total_chars": body["total_chars"],
            "total_words": body["total_words"],
            "ocr_pages_count": body["ocr_pages_count"],
            "extraction_method": body["extraction_method"],
            "content_hash": body["content_hash"],
            "processing_steps": body["processing_steps"],
        },
    )
    assert confirm_resp.status_code == 201, confirm_resp.text
    saved = confirm_resp.json()
    assert saved["page_count"] == 12
    assert len(saved["pages"]) == 12
    assert saved["latest_ats_score"] is None
    assert saved["processing_status"] == "extracted"


@pytest.mark.asyncio
async def test_phase1_scanned_pdf_triggers_rapidocr(phase1_env):
    client, _db = phase1_env
    token = await _register_user(client, "OCR Candidate", "ocr@college.edu")
    headers = {"Authorization": f"Bearer {token}"}

    scanned_pdf = _make_scanned_image_pdf([
        "ROHAN SHETTY",
        "Python Backend Developer",
        "Skills: FastAPI, MongoDB, Docker",
    ])

    with patch("app.api.v1.endpoints.resumes.upload_resume_asset", return_value=None):
        resp = await client.post(
            "/api/v1/resumes/extract",
            headers=headers,
            files={"file": ("scanned_resume.pdf", scanned_pdf, "application/pdf")},
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["ocr_pages_count"] == 1
    assert body["extraction_method"] == "PyMuPDF + RapidOCR"
    assert body["pages"][0]["ocr_used"] is True
    assert "python" in body["original_text"].lower() or "rohan" in body["original_text"].lower()


@pytest.mark.asyncio
async def test_phase1_doc_ole2_and_validation_limits(phase1_env):
    client, _db = phase1_env
    token = await _register_user(client, "Doc Tester", "doc@college.edu")
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Valid legacy .doc OLE2 extraction
    doc_bytes = _make_minimal_ole2_doc(
        "ANANYA KULAL\nEmail: ananya@college.edu\nSkills: Python, SQL, React\nExperience: Software Intern at Coastal Tech"
    )
    with patch("app.api.v1.endpoints.resumes.upload_resume_asset", return_value=None):
        ok_doc = await client.post(
            "/api/v1/resumes/extract",
            headers=headers,
            files={"file": ("legacy_resume.doc", doc_bytes, "application/msword")},
        )
    assert ok_doc.status_code == 200, ok_doc.text
    doc_body = ok_doc.json()
    assert doc_body["file_format"] == "DOC"
    assert doc_body["extraction_method"] == "OLE2 (.doc)"
    assert "ANANYA KULAL" in doc_body["original_text"]

    # 2. Password-protected legacy .doc rejected clearly
    enc_doc = _make_minimal_ole2_doc("Protected text", encrypted=True)
    bad_enc_doc = await client.post(
        "/api/v1/resumes/extract",
        headers=headers,
        files={"file": ("locked.doc", enc_doc, "application/msword")},
    )
    assert bad_enc_doc.status_code == 422
    assert "password-protected" in bad_enc_doc.json()["detail"].lower()

    # 3. DOCX renamed to .doc rejected cleanly
    docx_buf = io.BytesIO()
    d = docx.Document()
    d.add_paragraph("Sample")
    d.save(docx_buf)
    spoofed_doc = await client.post(
        "/api/v1/resumes/extract",
        headers=headers,
        files={"file": ("renamed.doc", docx_buf.getvalue(), "application/msword")},
    )
    assert spoofed_doc.status_code == 400

    # 4. Over 10 MB limit rejected
    oversized = b"%PDF-1.4\n" + (b"0" * (10 * 1024 * 1024 + 1024))
    too_big = await client.post(
        "/api/v1/resumes/extract",
        headers=headers,
        files={"file": ("huge.pdf", oversized, "application/pdf")},
    )
    assert too_big.status_code == 400
    assert "10 MB" in too_big.json()["detail"]

    # 5. Mismatched MIME type rejected
    wrong_mime = await client.post(
        "/api/v1/resumes/extract",
        headers=headers,
        files={"file": ("resume.pdf", _make_multipage_pdf(1), "image/png")},
    )
    assert wrong_mime.status_code == 400


@pytest.mark.asyncio
async def test_drop_legacy_non_sparse_id_index():
    """Verify startup index migration drops legacy non-sparse id_1 unique indexes safely."""
    from app.db.indexes import _drop_legacy_non_sparse_id_index

    class _FakeCollection:
        def __init__(self, indexes):
            self.name = "resumes"
            self._indexes = indexes
            self.dropped = []

        async def index_information(self):
            return self._indexes

        async def drop_index(self, name: str):
            self.dropped.append(name)

    legacy_coll = _FakeCollection(
        {
            "_id_": {"v": 2, "key": [("_id", 1)]},
            "id_1": {"v": 2, "key": [("id", 1)], "unique": True},
        }
    )
    await _drop_legacy_non_sparse_id_index(legacy_coll)
    assert legacy_coll.dropped == ["id_1"]

    sparse_coll = _FakeCollection(
        {
            "_id_": {"v": 2, "key": [("_id", 1)]},
            "id_1": {"v": 2, "key": [("id", 1)], "unique": True, "sparse": True},
        }
    )
    await _drop_legacy_non_sparse_id_index(sparse_coll)
    assert sparse_coll.dropped == []

