"""
app/services/resume_parser.py
------------------------------
Phase 1 Document Validation, Complete Multi-Page Extraction (PDF, DOCX, DOC),
Scanned PDF OCR Fallback (RapidOCR), Layout/Page Preservation, and Text Normalization.

Supports multi-page documents (1 to 10+ pages) with ZERO silent truncation.
Never invents user information.
"""
from __future__ import annotations

import hashlib
import html
import io
import logging
import re
import struct
import unicodedata
import zipfile
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

import docx
import olefile
import pymupdf as fitz  # PyMuPDF

from app.schemas.resume import (
    AchievementItem,
    CertificationItem,
    EducationItem,
    ExperienceItem,
    ExtractedPage,
    PersonalInfo,
    PipelineStepStatus,
    ProjectItem,
    ResumeData,
    TechnicalSkills,
)
from app.services.ai_service import AIGateway, AIGatewayUnavailableError, ai_gateway

logger = logging.getLogger(__name__)

MAX_RESUME_FILE_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_EXTENSIONS = {".pdf", ".docx", ".doc"}
OLE2_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"

# Lazily cached RapidOCR engine instance
_ocr_engine = None


def _get_ocr_engine():
    global _ocr_engine
    if _ocr_engine is None:
        from rapidocr_onnxruntime import RapidOCR
        _ocr_engine = RapidOCR()
    return _ocr_engine


class ResumeValidationError(Exception):
    """Raised when uploaded file type, size, MIME, or magic-byte signature is invalid."""


class ResumeExtractionError(Exception):
    """Raised when PDF, DOCX, or DOC is corrupted, encrypted, or has zero extractable text."""


@dataclass
class ExtractedDocumentResult:
    original_text: str
    pages: List[ExtractedPage]
    page_count: int
    total_chars: int
    total_words: int
    ocr_pages_count: int
    extraction_method: str
    content_hash: str
    warnings: List[str] = field(default_factory=list)


def validate_uploaded_file(filename: str, content_type: Optional[str], file_bytes: bytes) -> str:
    """
    Validate extension, MIME type (when provided), 10 MB limit, non-empty payload,
    and actual file header/container structure.
    Returns normalized extension: 'pdf', 'docx', or 'doc'.
    """
    if not filename or "." not in filename:
        raise ResumeValidationError("Filename must include a .pdf, .docx, or .doc extension.")

    ext = "." + filename.rsplit(".", 1)[-1].lower().strip()
    if ext not in ALLOWED_EXTENSIONS:
        raise ResumeValidationError(
            f"Unsupported file format '{ext}'. Only PDF, DOCX, and DOC files are accepted."
        )

    if not file_bytes or len(file_bytes) == 0:
        raise ResumeValidationError("Uploaded file is empty (0 bytes).")

    if len(file_bytes) > MAX_RESUME_FILE_BYTES:
        mb = len(file_bytes) / (1024 * 1024)
        raise ResumeValidationError(f"File size ({mb:.2f} MB) exceeds the 10 MB maximum limit.")

    # Cross-check explicitly incompatible MIME types (while allowing generic octet-stream)
    ctype = (content_type or "").split(";")[0].strip().lower()
    if ctype and ctype != "application/octet-stream":
        allowed_mimes = {
            ".pdf": {"application/pdf", "application/x-pdf"},
            ".docx": {
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "application/zip",
            },
            ".doc": {"application/msword", "application/vnd.ms-word", "application/x-msword"},
        }
        if ctype not in allowed_mimes[ext]:
            raise ResumeValidationError(
                f"MIME type '{ctype}' does not match '{ext}' resume format."
            )

    if ext == ".pdf":
        # PDF signature usually starts at byte 0 (or within first 1024 bytes per spec)
        if b"%PDF-" not in file_bytes[:1024]:
            raise ResumeValidationError(
                "File extension is .pdf but file signature is not a valid PDF document."
            )
        return "pdf"

    if ext == ".docx":
        # Encrypted Office XML files are wrapped in an OLE2 container with EncryptedPackage stream
        if file_bytes[:8] == OLE2_MAGIC:
            try:
                if olefile.isOleFile(io.BytesIO(file_bytes)):
                    with olefile.OleFileIO(io.BytesIO(file_bytes)) as ole:
                        if ole.exists("EncryptedPackage"):
                            raise ResumeValidationError(
                                "This DOCX document is password-protected or encrypted. Please upload an unlocked file."
                            )
            except ResumeValidationError:
                raise
            except Exception:
                pass
            raise ResumeValidationError(
                "This .docx file appears to be an OLE2/legacy .doc or encrypted container rather than a standard DOCX."
            )

        if not file_bytes[:4].startswith(b"PK\x03\x04"):
            raise ResumeValidationError(
                "File extension is .docx but file header is not a valid DOCX archive."
            )
        try:
            with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
                names = set(zf.namelist())
                if "word/document.xml" not in names:
                    raise ResumeValidationError("Invalid DOCX structure: missing word/document.xml.")
        except zipfile.BadZipFile as exc:
            raise ResumeValidationError("Malformed or corrupted DOCX file.") from exc
        return "docx"

    # Legacy .doc binary (OLE2 Compound Document)
    if file_bytes[:4].startswith(b"PK\x03\x04"):
        raise ResumeValidationError(
            "File has a .doc extension but is actually a ZIP/DOCX container. Please rename or save as .docx."
        )
    if file_bytes[:8] != OLE2_MAGIC:
        raise ResumeValidationError(
            "File extension is .doc but file signature is not a valid Microsoft Word (.doc) document."
        )
    try:
        if not olefile.isOleFile(io.BytesIO(file_bytes)):
            raise ResumeValidationError("Malformed or corrupted .doc container.")
        with olefile.OleFileIO(io.BytesIO(file_bytes)) as ole:
            if not ole.exists("WordDocument"):
                raise ResumeValidationError("Invalid .doc file: missing WordDocument stream.")
            if ole.exists("Encryption") or ole.exists("EncryptedPackage"):
                raise ResumeValidationError(
                    "This .doc file is password-protected or encrypted. Please upload an unlocked document."
                )
    except ResumeValidationError:
        raise
    except Exception as exc:
        raise ResumeValidationError(f"Corrupted .doc file: {exc}") from exc

    return "doc"


def _ocr_pdf_page(page: fitz.Page) -> str:
    """Render a PDF page to a high-DPI bitmap and extract text using RapidOCR."""
    try:
        matrix = fitz.Matrix(2.0, 2.0)  # 144 DPI crisp rendering
        pix = page.get_pixmap(matrix=matrix, alpha=False)
        img_bytes = pix.tobytes("png")
        engine = _get_ocr_engine()
        result, _elapse = engine(img_bytes)
        if not result:
            return ""
        # Each entry is [bbox, text, confidence]
        lines = [str(item[1]).strip() for item in result if len(item) >= 2 and str(item[1]).strip()]
        return "\n".join(lines)
    except Exception as exc:
        logger.warning("RapidOCR failed on page %s: %s", page.number + 1, exc)
        return ""


def _extract_pdf_page_layout_text(page: fitz.Page) -> str:
    """
    Preserve visual reading layout across single and multi-column resumes using PyMuPDF blocks,
    falling back to standard text extraction if blocks are empty.
    """
    blocks = page.get_text("blocks") or []
    text_blocks = [b for b in blocks if len(b) >= 7 and b[6] == 0 and str(b[4]).strip()]
    if not text_blocks:
        return (page.get_text("text") or "").strip()

    # Detect two-column layout heuristic: blocks cleanly split left/right without spanning center
    page_mid = page.rect.width / 2.0
    left_cols = [b for b in text_blocks if b[2] <= page_mid + 18]
    right_cols = [b for b in text_blocks if b[0] >= page_mid - 18]

    if len(left_cols) >= 2 and len(right_cols) >= 2 and (len(left_cols) + len(right_cols)) >= len(text_blocks) * 0.7:
        # Read top-spanning header blocks first, then left column, then right column
        spanning = sorted(
            [b for b in text_blocks if b not in left_cols and b not in right_cols],
            key=lambda b: (round(b[1], 1), round(b[0], 1)),
        )
        left_sorted = sorted(left_cols, key=lambda b: (round(b[1], 1), round(b[0], 1)))
        right_sorted = sorted(right_cols, key=lambda b: (round(b[1], 1), round(b[0], 1)))
        ordered = spanning + left_sorted + right_sorted
    else:
        ordered = sorted(text_blocks, key=lambda b: (round(b[1], 1), round(b[0], 1)))

    return "\n".join(str(b[4]).strip() for b in ordered if str(b[4]).strip()).strip()


def extract_complete_pdf(file_bytes: bytes) -> ExtractedDocumentResult:
    """
    Extract ALL pages of a PDF (1 to 10+ pages), preserving layout order, hyperlinks,
    and running RapidOCR automatically on scanned/image-only pages.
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

        pages_out: List[ExtractedPage] = []
        all_links: List[str] = []
        ocr_pages_count = 0

        for page_index in range(doc.page_count):
            page = doc.load_page(page_index)
            page_num = page_index + 1
            raw_text = _extract_pdf_page_layout_text(page)
            ocr_used = False

            # Trigger OCR when selectable text is absent or negligible (< 20 chars)
            if len(re.sub(r"\s+", "", raw_text)) < 20:
                ocr_text = _ocr_pdf_page(page)
                if ocr_text.strip():
                    raw_text = ocr_text
                    ocr_used = True
                    ocr_pages_count += 1

            page_links: List[str] = []
            for link in page.get_links() or []:
                uri = link.get("uri")
                if uri and isinstance(uri, str) and uri.startswith(("http://", "https://", "mailto:")):
                    clean_uri = uri.replace("mailto:", "")
                    if clean_uri not in page_links:
                        page_links.append(clean_uri)
                    if clean_uri not in all_links:
                        all_links.append(clean_uri)

            normalized_page_text = normalize_extracted_text(raw_text)
            extra_page_links = [lk for lk in page_links if lk not in normalized_page_text]
            if extra_page_links:
                normalized_page_text = (
                    f"{normalized_page_text}\nLinks: {' | '.join(extra_page_links)}".strip()
                )

            words = re.findall(r"\S+", normalized_page_text)
            pages_out.append(
                ExtractedPage(
                    page_number=page_num,
                    text=normalized_page_text,
                    char_count=len(normalized_page_text),
                    word_count=len(words),
                    ocr_used=ocr_used,
                    links=page_links,
                )
            )

        combined_text = "\n\n".join(p.text for p in pages_out if p.text.strip()).strip()
        if not combined_text:
            raise ResumeExtractionError(
                "No readable text could be extracted from this PDF, even after OCR inspection."
            )

        if ocr_pages_count > 0:
            warnings.append(
                f"Scanned content detected on {ocr_pages_count} page(s); OCR extracted text automatically."
            )

        total_chars = len(combined_text)
        total_words = len(re.findall(r"\S+", combined_text))
        method = "PyMuPDF + RapidOCR" if ocr_pages_count > 0 else "PyMuPDF"

        return ExtractedDocumentResult(
            original_text=combined_text,
            pages=pages_out,
            page_count=doc.page_count,
            total_chars=total_chars,
            total_words=total_words,
            ocr_pages_count=ocr_pages_count,
            extraction_method=method,
            content_hash=compute_content_hash(combined_text),
            warnings=warnings,
        )
    finally:
        doc.close()


def extract_complete_docx(file_bytes: bytes) -> ExtractedDocumentResult:
    """
    Extract headers, paragraphs, tables, footers, and hyperlinks from DOCX in document order,
    preserving explicit page breaks when present.
    """
    warnings: List[str] = []
    try:
        document = docx.Document(io.BytesIO(file_bytes))
    except Exception as exc:
        raise ResumeExtractionError(f"Unable to parse DOCX document: {exc}") from exc

    pages_lines: List[List[str]] = [[]]
    seen_header_footer: set[str] = set()

    # Extract header text once
    for section in document.sections:
        for para in section.header.paragraphs:
            t = para.text.strip()
            if t and t not in seen_header_footer:
                seen_header_footer.add(t)
                pages_lines[0].append(t)

    # Extract hyperlinks from relationships
    hyperlink_urls: List[str] = []
    try:
        for rel in document.part.rels.values():
            if "hyperlink" in rel.reltype and isinstance(rel.target_ref, str):
                url = rel.target_ref.replace("mailto:", "").strip()
                if url.startswith(("http://", "https://")) or "@" in url:
                    if url not in hyperlink_urls:
                        hyperlink_urls.append(url)
    except Exception:
        pass

    # Iterate body child elements (paragraphs & tables) in exact document order
    body_xml = document.element.body
    para_map = {p._element: p for p in document.paragraphs}
    table_map = {t._element: t for t in document.tables}

    for child in body_xml:
        if child in para_map:
            para = para_map[child]
            # Check for explicit page break inside runs
            xml_str = child.xml
            if 'w:type="page"' in xml_str and pages_lines[-1]:
                pages_lines.append([])
            t = para.text.strip()
            if t:
                pages_lines[-1].append(t)
        elif child in table_map:
            tbl = table_map[child]
            for row in tbl.rows:
                row_cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                deduped: List[str] = []
                for c in row_cells:
                    if not deduped or deduped[-1] != c:
                        deduped.append(c)
                if deduped:
                    pages_lines[-1].append(" | ".join(deduped))

    # Extract footers
    for section in document.sections:
        for para in section.footer.paragraphs:
            t = para.text.strip()
            if t and t not in seen_header_footer:
                seen_header_footer.add(t)
                pages_lines[-1].append(t)

    if document.tables:
        warnings.append(
            f"Detected {len(document.tables)} table(s) in DOCX; tabular rows were preserved."
        )

    pages_out: List[ExtractedPage] = []
    for idx, lines in enumerate(pages_lines, start=1):
        norm = normalize_extracted_text("\n".join(lines))
        if idx == len(pages_lines):
            extra_links = [u for u in hyperlink_urls if u not in norm]
            if extra_links:
                norm = f"{norm}\nLinks: {' | '.join(extra_links)}".strip()
        if norm:
            pages_out.append(
                ExtractedPage(
                    page_number=idx,
                    text=norm,
                    char_count=len(norm),
                    word_count=len(re.findall(r"\S+", norm)),
                    ocr_used=False,
                    links=hyperlink_urls if idx == len(pages_lines) else [],
                )
            )

    combined = "\n\n".join(p.text for p in pages_out).strip()
    if not combined:
        raise ResumeExtractionError("No readable text found inside the DOCX document.")

    return ExtractedDocumentResult(
        original_text=combined,
        pages=pages_out,
        page_count=len(pages_out),
        total_chars=len(combined),
        total_words=len(re.findall(r"\S+", combined)),
        ocr_pages_count=0,
        extraction_method="python-docx",
        content_hash=compute_content_hash(combined),
        warnings=warnings,
    )


def extract_complete_doc(file_bytes: bytes) -> ExtractedDocumentResult:
    """
    Extract text from legacy Microsoft Word binary `.doc` (OLE2 Compound File)
    by reading the WordDocument FIB + Table stream piece table (Clx/Pcd),
    with a safe UTF-16LE / CP1252 text stream fallback if piece-table metadata is non-standard.
    """
    warnings: List[str] = []
    try:
        ole = olefile.OleFileIO(io.BytesIO(file_bytes))
    except Exception as exc:
        raise ResumeExtractionError(f"Unable to open legacy .doc container: {exc}") from exc

    extracted_raw = ""
    try:
        word_stream = ole.openstream("WordDocument").read()
        if len(word_stream) < 0x200:
            raise ResumeExtractionError("Corrupted .doc WordDocument stream (header too short).")

        # FIB base flags at offset 0x0A (10): bit 8 (0x0100) indicates encrypted document
        fib_flags = struct.unpack_from("<H", word_stream, 10)[0]
        if fib_flags & 0x0100:
            raise ResumeExtractionError(
                "This .doc document is password-protected or encrypted. Please upload an unlocked document."
            )

        table_name = "1Table" if (fib_flags & 0x0200) else "0Table"
        ccp_text = struct.unpack_from("<I", word_stream, 0x004C)[0] if len(word_stream) > 0x50 else 0

        # Attempt structured Piece Table (Clx) extraction from FIB -> fcClx / lcbClx (offset 0x01A2)
        if ole.exists(table_name) and len(word_stream) >= 0x01AA:
            table_stream = ole.openstream(table_name).read()
            fc_clx, lcb_clx = struct.unpack_from("<II", word_stream, 0x01A2)
            if lcb_clx > 0 and fc_clx + lcb_clx <= len(table_stream):
                clx = table_stream[fc_clx : fc_clx + lcb_clx]
                pos = 0
                # Skip Prc structures (0x01) to find Pcdt (0x02)
                while pos < len(clx) and clx[pos] == 0x01:
                    if pos + 3 > len(clx):
                        break
                    cb_grpprl = struct.unpack_from("<H", clx, pos + 1)[0]
                    pos += 3 + cb_grpprl
                if pos + 5 <= len(clx) and clx[pos] == 0x02:
                    lcb_plc = struct.unpack_from("<I", clx, pos + 1)[0]
                    plc = clx[pos + 5 : pos + 5 + lcb_plc]
                    # PlcPcd has (n+1) 4-byte CPs followed by n 8-byte PCD entries: 4*(n+1) + 8*n = 12*n + 4
                    if len(plc) >= 16 and (len(plc) - 4) % 12 == 0:
                        n_pieces = (len(plc) - 4) // 12
                        cps = [struct.unpack_from("<I", plc, i * 4)[0] for i in range(n_pieces + 1)]
                        chunks: List[str] = []
                        pcd_base = (n_pieces + 1) * 4
                        for idx in range(n_pieces):
                            cp_start, cp_end = cps[idx], cps[idx + 1]
                            char_len = max(0, cp_end - cp_start)
                            fc_raw = struct.unpack_from("<I", plc, pcd_base + idx * 8 + 2)[0]
                            is_ansi = bool(fc_raw & 0x40000000)
                            if is_ansi:
                                byte_offset = (fc_raw & 0x3FFFFFFF) // 2
                                slice_bytes = word_stream[byte_offset : byte_offset + char_len]
                                chunks.append(slice_bytes.decode("cp1252", errors="ignore"))
                            else:
                                byte_offset = fc_raw & 0x3FFFFFFF
                                slice_bytes = word_stream[byte_offset : byte_offset + char_len * 2]
                                chunks.append(slice_bytes.decode("utf-16-le", errors="ignore"))
                        candidate = "".join(chunks)
                        if ccp_text and len(candidate) > ccp_text:
                            candidate = candidate[:ccp_text]
                        extracted_raw = candidate

        # Fallback scan if piece table wasn't cleanly decoded
        if not extracted_raw.strip():
            # Word stores main text starting near offset 0x800 in WordDocument stream
            body_slice = word_stream[0x800:]
            utf16_runs = re.findall(rb"(?:[\x20-\x7e\r\n\t]\x00){8,}", body_slice)
            if utf16_runs:
                extracted_raw = "\n".join(r.decode("utf-16-le", errors="ignore") for r in utf16_runs)
            else:
                ascii_runs = re.findall(rb"[\x20-\x7e\r\n\t]{12,}", body_slice)
                extracted_raw = "\n".join(r.decode("cp1252", errors="ignore") for r in ascii_runs)
            warnings.append("Used stream scan fallback for legacy .doc; please verify extracted formatting.")
    finally:
        ole.close()

    # Clean Word special control chars (field markers 0x13/0x14/0x15, cell/row markers 0x07, page break 0x0C)
    cleaned_raw = extracted_raw.replace("\x07", " | ").replace("\x0b", "\n").replace("\x0c", "\n\n---PAGE_BREAK---\n\n")
    # Strip embedded Word field instructions like HYPERLINK "url"
    cleaned_raw = re.sub(r"\x13[^\x14\x15]*\x14", "", cleaned_raw)
    cleaned_raw = re.sub(r"[\x00-\x08\x0e-\x1f]", "", cleaned_raw)

    raw_pages = [seg.strip() for seg in cleaned_raw.split("---PAGE_BREAK---") if seg.strip()]
    if not raw_pages:
        raw_pages = [cleaned_raw]

    pages_out: List[ExtractedPage] = []
    for idx, seg in enumerate(raw_pages, start=1):
        norm = normalize_extracted_text(seg)
        if norm:
            pages_out.append(
                ExtractedPage(
                    page_number=idx,
                    text=norm,
                    char_count=len(norm),
                    word_count=len(re.findall(r"\S+", norm)),
                    ocr_used=False,
                    links=[],
                )
            )

    combined = "\n\n".join(p.text for p in pages_out).strip()
    if not combined:
        raise ResumeExtractionError("No readable text found inside the legacy .doc file.")

    return ExtractedDocumentResult(
        original_text=combined,
        pages=pages_out,
        page_count=len(pages_out),
        total_chars=len(combined),
        total_words=len(re.findall(r"\S+", combined)),
        ocr_pages_count=0,
        extraction_method="OLE2 (.doc)",
        content_hash=compute_content_hash(combined),
        warnings=warnings,
    )


def extract_text_from_pdf(file_bytes: bytes) -> Tuple[str, List[str]]:
    """Backward-compatible wrapper returning (original_text, warnings)."""
    res = extract_complete_pdf(file_bytes)
    return res.original_text, res.warnings


def extract_text_from_docx(file_bytes: bytes) -> Tuple[str, List[str]]:
    """Backward-compatible wrapper returning (original_text, warnings)."""
    res = extract_complete_docx(file_bytes)
    return res.original_text, res.warnings


def extract_complete_document(
    filename: str,
    content_type: Optional[str],
    file_bytes: bytes,
) -> Tuple[str, ExtractedDocumentResult]:
    """
    Phase 1 Complete Document Extraction Pipeline:
      Validate (PDF/DOCX/DOC, <=10MB, magic bytes) -> Extract all pages (with RapidOCR on scanned pages)
      -> Clean & normalize without truncating or discarding user content.
    """
    ext = validate_uploaded_file(filename, content_type, file_bytes)
    if ext == "pdf":
        result = extract_complete_pdf(file_bytes)
    elif ext == "docx":
        result = extract_complete_docx(file_bytes)
    else:
        result = extract_complete_doc(file_bytes)
    return ext, result


def normalize_extracted_text(raw_text: str) -> str:
    """
    Clean ligatures, invisible Unicode chars, inconsistent bullets, and excessive whitespace
    while strictly preserving all readable text content.
    """
    text = unicodedata.normalize("NFKC", raw_text or "")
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
        stripped = re.sub(r"^\s*[•●▪◦▸▹➢➤❖\-–—\*]+\s+", "- ", line)
        stripped = re.sub(r"[ \t]{2,}", " ", stripped).strip()
        cleaned_lines.append(stripped)

    normalized = "\n".join(cleaned_lines)
    normalized = re.sub(r"\n{3,}", "\n\n", normalized).strip()
    return normalized


def compute_content_hash(text_or_payload: str) -> str:
    canonical = re.sub(r"\s+", " ", (text_or_payload or "").strip().lower())
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _text_to_safe_html(text: str) -> str:
    raw = (text or "").strip()
    if not raw:
        return ""
    if re.search(r"<(p|ul|ol|li|strong|em|br)\b", raw, re.IGNORECASE):
        return raw

    lines = [ln.strip() for ln in raw.split("\n") if ln.strip()]
    bullets: List[str] = []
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
            output_parts.append(f"<p>{html.escape(ln)}</p>")

    flush_bullets()
    return "".join(output_parts)


def deterministic_resume_parser(normalized_text: str) -> ResumeData:
    """
    Conservative fallback parser using regex and explicit section headings.
    Only extracts verbatim text present in `normalized_text`; NEVER invents details.
    """
    lines = [ln.strip() for ln in normalized_text.split("\n") if ln.strip()]

    email_match = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", normalized_text)
    phone_match = re.search(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}", normalized_text)
    linkedin_match = re.search(r"https?://(?:www\.)?linkedin\.com/[^\s|,]+", normalized_text, re.IGNORECASE)
    github_match = re.search(r"https?://(?:www\.)?github\.com/[^\s|,]+", normalized_text, re.IGNORECASE)

    full_name = ""
    for line in lines[:5]:
        if "@" in line or "http" in line.lower() or len(line) > 60:
            continue
        if re.match(r"^[A-Za-z][A-Za-z .'-]{1,50}$", line):
            full_name = line
            break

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
        if line.lower().startswith(("embedded links:", "links:")):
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

    raw_skills: List[str] = []
    for sk_line in sections["skills"]:
        if re.search(r"https?://", sk_line, re.IGNORECASE):
            continue
        body = sk_line.split(":", 1)[-1] if ":" in sk_line else sk_line
        body = re.sub(r"^- ", "", body)
        for token in re.split(r"[,|•;]", body):
            tok = token.strip()
            if 1 <= len(tok) <= 40:
                raw_skills.append(tok)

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
  "education": [{"institution": "", "degree": "", "field_of_study": "", "start_date": "", "end_date": "", "gpa": "", "description_html": ""}],
  "experience": [{"company": "", "role": "", "location": "", "start_date": "", "end_date": "", "current": false, "description_html": ""}],
  "projects": [{"name": "", "role": "", "tech_stack": [], "link": "", "start_date": "", "end_date": "", "description_html": ""}],
  "technical_skills": {"languages": [], "frameworks": [], "tools": [], "databases": [], "soft_skills": [], "all_skills": []},
  "certifications": [{"name": "", "issuer": "", "issue_date": "", "credential_url": ""}],
  "achievements": [{"title": "", "issuer": "", "date": "", "description_html": ""}]
}"""


def _sanitize_parsed_payload(raw_json: Dict[str, Any]) -> Dict[str, Any]:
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
    Runs Upload -> Validation -> Complete Multi-Page Extraction -> Normalization
    -> AI Parsing -> Pydantic Validation (used by legacy AI parse endpoint).
    """
    gw = gateway or ai_gateway
    steps: Dict[str, PipelineStepStatus] = {}

    ext, extracted = extract_complete_document(filename, content_type, file_bytes)
    warnings = list(extracted.warnings)

    steps["validation"] = PipelineStepStatus(
        status="completed",
        detail=f"Validated .{ext} file ({len(file_bytes)} bytes).",
    )
    steps["extraction"] = PipelineStepStatus(
        status="completed",
        detail=(
            f"Extracted {extracted.total_chars} chars across {extracted.page_count} page(s) "
            f"using {extracted.extraction_method}."
        ),
    )
    steps["normalization"] = PipelineStepStatus(
        status="completed",
        detail=f"Normalized {extracted.total_words} words (SHA-256 computed).",
    )

    ai_provider_used: Optional[str] = None
    ai_fallback_used = False
    parsed_resume: Optional[ResumeData] = None

    try:
        raw_json, ai_res = await gw.generate_json(
            system_prompt=_AI_PARSE_SYSTEM_PROMPT,
            user_prompt=f"RESUME TEXT:\n\n{extracted.original_text}",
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
        parsed_resume = deterministic_resume_parser(extracted.original_text)
        warnings.append(
            "AI Gateway providers are currently unavailable or unconfigured; "
            "deterministic parser extracted sections directly from text."
        )
        steps["ai_parsing"] = PipelineStepStatus(
            status="fallback",
            detail=f"AI unavailable ({exc}); used deterministic parser.",
        )
    except Exception as exc:
        ai_fallback_used = True
        parsed_resume = deterministic_resume_parser(extracted.original_text)
        warnings.append(
            f"AI output failed schema validation ({exc}); fell back to deterministic parser."
        )
        steps["ai_parsing"] = PipelineStepStatus(
            status="fallback",
            detail=f"Fallback to deterministic parser: {exc}",
        )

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
        "original_text": extracted.original_text,
        "pages": extracted.pages,
        "page_count": extracted.page_count,
        "total_chars": extracted.total_chars,
        "total_words": extracted.total_words,
        "ocr_pages_count": extracted.ocr_pages_count,
        "extraction_method": extracted.extraction_method,
        "structured_resume_data": validated_resume,
        "content_hash": extracted.content_hash,
        "ai_provider_used": ai_provider_used,
        "ai_fallback_used": ai_fallback_used,
        "warnings": warnings,
        "processing_steps": steps,
    }
