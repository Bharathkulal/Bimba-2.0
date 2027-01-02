"""
app/api/v1/endpoints/resumes.py
--------------------------------
Comprehensive AI-Powered Resume Management, Builder, Parser, ATS & PDF Export endpoints.
All operations are strictly scoped to the authenticated user (`current_user["_id"]`).

Endpoints:
  GET    /api/v1/resumes/                   — list authenticated user's resumes
  POST   /api/v1/resumes/                   — create resume from scratch
  POST   /api/v1/resumes/upload             — validate, extract (PyMuPDF/docx), normalize, AI parse (for user review)
  POST   /api/v1/resumes/upload/confirm     — confirm verified upload, save to MongoDB, run ATS + Skill Gap + Job Matching
  GET    /api/v1/resumes/{id}               — get full resume (original + structured + edited)
  PUT    /api/v1/resumes/{id}               — update edited_resume (preserves original_resume, original_text, structured_resume_data)
  DELETE /api/v1/resumes/{id}               — delete resume & scoped analysis records
  POST   /api/v1/resumes/{id}/duplicate     — duplicate edited resume into a new record
  POST   /api/v1/resumes/{id}/set-default   — mark resume as default placement profile
  POST   /api/v1/resumes/{id}/ats-analyze   — run Python ATS analysis & save report
  GET    /api/v1/resumes/{id}/ats-analysis  — get latest ATS report for resume
  POST   /api/v1/resumes/{id}/ai-assist     — AI section improvement (before/after preview, never auto-overwrites)
  POST   /api/v1/resumes/{id}/pipeline      — run ATS + Skill Gap + Job Matching pipeline
  GET    /api/v1/resumes/{id}/pipeline      — fetch latest pipeline status & results
  GET    /api/v1/resumes/{id}/download      — export edited_resume as formatted PDF
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError, PyMongoError

from app.api.v1.endpoints.auth import get_current_user
from app.db.mongodb import get_database
from app.schemas.resume import (
    AIAssistRequest,
    AIAssistResponse,
    AIDecisionRequest,
    AIModificationRecord,
    ATSAnalysisResponse,
    ATSAnalyzeRequest,
    ATSCategoryDetail,
    ATSSuggestion,
    ContentVerificationReport,
    DocumentCustomizationRequest,
    DocumentGenerationStage,
    DocumentGenerationStatusResponse,
    DocumentPreviewResponse,
    DocumentVerificationReport,
    ExtractedPage,
    FormattingConfig,
    FormattingIssue,
    GeneratedDocumentMetadata,
    OriginalResumeMetadata,
    Phase1ConfirmRequest,
    Phase1ExtractResponse,
    Phase2ApproveRequest,
    Phase2MissingContentResponse,
    Phase2ParsedResponse,
    Phase2ParsedResume,
    Phase2StageInfo,
    Phase2StatusResponse,
    Phase2UpdateRequest,
    PipelineStepStatus,
    PipelineSummaryResponse,
    ResumeCreate,
    ResumeData,
    ResumeResponse,
    ResumeUpdate,
    ResumeVersionSnapshot,
    SourceMappingEntry,
    TemplateDefinitionSchema,
    UploadConfirmRequest,
    UploadParsePreviewResponse,
    legacy_sections_to_resume_data,
)
from app.services.ai_service import AIGatewayUnavailableError, ai_gateway
from app.services.ats_scorer import analyze_resume_ats
from app.services.document_templates import TEMPLATES_LIST, resolve_template_spec
from app.services.document_verifier import verify_generated_documents
from app.services.docx_generator import generate_resume_docx
from app.services.pdf_generator import generate_resume_pdf, render_pdf_pages_as_png_data_uris
from app.services.phase2_parser import (
    apply_resolutions_to_parsed,
    build_content_verification_report,
    build_initial_phase2_stages,
    build_source_mappings,
    normalize_and_segment_pages,
    phase2_to_canonical_resume_data,
    run_phase2_parsing_pipeline,
)
from app.services.pipeline_service import (
    execute_post_storage_pipeline,
    run_job_matching,
    run_skill_gap_analysis,
)
from app.services.resume_parser import (
    ResumeExtractionError,
    ResumeValidationError,
    compute_content_hash,
    deterministic_resume_parser,
    extract_complete_document,
    parse_resume_file_pipeline,
)
from app.services.storage_service import upload_resume_asset
from app.services.devops_logger import schedule_devops_log

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/resumes", tags=["Resumes"])


def _resolve_id(resume_id: str) -> ObjectId:
    try:
        return ObjectId(resume_id)
    except (InvalidId, Exception):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid resume ID.")


def _extract_edited_resume_data(doc: dict) -> ResumeData:
    if doc.get("edited_resume"):
        return ResumeData.model_validate(doc["edited_resume"])
    if doc.get("structured_resume_data"):
        return ResumeData.model_validate(doc["structured_resume_data"])
    return legacy_sections_to_resume_data(doc.get("sections") or {})


def _doc_to_response(doc: dict) -> ResumeResponse:
    edited = _extract_edited_resume_data(doc)
    structured_raw = doc.get("structured_resume_data")
    structured = ResumeData.model_validate(structured_raw) if structured_raw else None

    raw_steps = doc.get("processing_steps") or {}
    parsed_steps: Dict[str, PipelineStepStatus] = {}
    for k, v in raw_steps.items():
        if isinstance(v, dict):
            parsed_steps[k] = PipelineStepStatus.model_validate(v)

    created_at = doc.get("created_at")
    updated_at = doc.get("updated_at")
    approved_at = doc.get("phase2_approved_at")

    p2_parsed_raw = doc.get("phase2_parsed_data")
    p2_parsed = Phase2ParsedResume.model_validate(p2_parsed_raw) if p2_parsed_raw else None
    p2_init_raw = doc.get("phase2_initial_parsed_data")
    p2_init = Phase2ParsedResume.model_validate(p2_init_raw) if p2_init_raw else p2_parsed
    p2_report_raw = doc.get("phase2_verification_report")
    p2_report = ContentVerificationReport.model_validate(p2_report_raw) if p2_report_raw else None

    return ResumeResponse(
        id=str(doc["_id"]),
        user_id=doc["user_id"],
        title=doc["title"],
        target_role=doc.get("target_role", ""),
        version=doc.get("version", "v1.0"),
        is_default=bool(doc.get("is_default", False)),
        source_type=doc.get("source_type", "created"),
        processing_status=doc.get("processing_status", "completed"),
        processing_steps=parsed_steps,
        content_hash=doc.get("content_hash", ""),
        original_resume=doc.get("original_resume") or {},
        original_text=doc.get("original_text", ""),
        pages=[ExtractedPage.model_validate(p) for p in (doc.get("pages") or [])],
        page_count=int(doc.get("page_count") or 1),
        total_chars=int(doc.get("total_chars") or len(doc.get("original_text", ""))),
        total_words=int(doc.get("total_words") or len((doc.get("original_text", "")).split())),
        ocr_pages_count=int(doc.get("ocr_pages_count") or 0),
        extraction_method=str(doc.get("extraction_method") or ""),
        structured_resume_data=structured,
        edited_resume=edited,
        latest_ats_score=doc.get("latest_ats_score"),
        phase2_status=str(doc.get("phase2_status") or ("completed" if doc.get("source_type") == "created" else "pending")),
        phase2_approved=bool(doc.get("phase2_approved", False)),
        phase2_approved_at=approved_at.isoformat() if hasattr(approved_at, "isoformat") else (str(approved_at) if approved_at else None),
        phase2_provider_used=doc.get("phase2_provider_used"),
        phase2_stages=[Phase2StageInfo.model_validate(s) for s in (doc.get("phase2_stages") or [])],
        phase2_parsed_data=p2_parsed,
        phase2_initial_parsed_data=p2_init,
        phase2_source_mapping=[SourceMappingEntry.model_validate(m) for m in (doc.get("phase2_source_mapping") or [])],
        phase2_verification_report=p2_report,
        phase3_section_reviews=dict(doc.get("phase3_section_reviews") or {}),
        version_history=[ResumeVersionSnapshot.model_validate(v) for v in (doc.get("version_history") or [])],
        ai_modification_history=[AIModificationRecord.model_validate(m) for m in (doc.get("ai_modification_history") or [])],
        phase2_error=doc.get("phase2_error"),
        created_at=created_at.isoformat() if hasattr(created_at, "isoformat") else str(created_at),
        updated_at=updated_at.isoformat() if hasattr(updated_at, "isoformat") else str(updated_at),
    )


def _ats_doc_to_response(doc: dict) -> ATSAnalysisResponse:
    created_at = doc.get("created_at")
    return ATSAnalysisResponse(
        id=str(doc["_id"]),
        resume_id=doc["resume_id"],
        user_id=doc["user_id"],
        overall_score=int(doc.get("overall_score", 0)),
        breakdown=doc.get("breakdown")
        or {
            "resume_structure": 0,
            "relevant_skills": 0,
            "keyword_coverage": doc.get("keyword_score", 0),
            "content_quality": 0,
            "experience_project_quality": doc.get("impact_score", 0),
            "formatting_compatibility": doc.get("formatting_score", 0),
        },
        category_details=[
            ATSCategoryDetail.model_validate(cd) for cd in (doc.get("category_details") or [])
        ],
        fresher_evaluated=bool(doc.get("fresher_evaluated", False)),
        repeated_phrases=doc.get("repeated_phrases") or [],
        weak_verbs_found=doc.get("weak_verbs_found") or [],
        matched_keywords=doc.get("matched_keywords") or [],
        missing_keywords=doc.get("missing_keywords") or [],
        skills_analysis=doc.get("skills_analysis") or {"verified_in_context": [], "listed_only": []},
        formatting_issues=[
            FormattingIssue.model_validate(i) for i in (doc.get("formatting_issues") or [])
        ],
        strengths=doc.get("strengths") or [],
        improvement_suggestions=[
            ATSSuggestion.model_validate(s) for s in (doc.get("suggested_improvements") or [])
        ],
        target_role_used=doc.get("target_role_used", ""),
        metrics=doc.get("metrics") or {},
        created_at=created_at.isoformat() if hasattr(created_at, "isoformat") else str(created_at),
    )


async def _get_owned_resume_doc(
    db: AsyncIOMotorDatabase, resume_id: str, user_id: str
) -> dict:
    doc = await db.resumes.find_one({"_id": _resolve_id(resume_id), "user_id": user_id})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    return doc


async def _insert_resume_document(
    db: AsyncIOMotorDatabase, doc: dict, context_label: str
) -> str:
    """Insert a resume document with explicit MongoDB duplicate/write error logging."""
    try:
        result = await db.resumes.insert_one(doc)
        return str(result.inserted_id)
    except DuplicateKeyError as exc:
        logger.exception("MongoDB DuplicateKeyError while saving resume (%s): %s", context_label, exc)
        errmsg = str(exc)
        if "content_hash" in errmsg:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate resume detected: this document is already saved in your account.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database unique index conflict while saving resume ({context_label}). Check MongoDB index configuration.",
        ) from exc
    except PyMongoError as exc:
        logger.exception("MongoDB write error while saving resume (%s): %s", context_label, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to persist resume to MongoDB ({context_label}). Please retry.",
        ) from exc


# ── GET / (list) ───────────────────────────────────────────────────────────────

@router.get("/", response_model=List[ResumeResponse])
async def list_resumes(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    cursor = db.resumes.find({"user_id": user_id}).sort([("is_default", -1), ("updated_at", -1)])
    return [_doc_to_response(doc) async for doc in cursor]


@router.get("/templates", response_model=List[TemplateDefinitionSchema])
async def list_resume_templates(
    current_user: dict = Depends(get_current_user),
):
    """Return all registered Phase 5 PDF/DOCX resume templates."""
    return [TemplateDefinitionSchema(**asdict(t)) for t in TEMPLATES_LIST]


# ── POST / (create from scratch) ───────────────────────────────────────────────

@router.post("/", response_model=ResumeResponse, status_code=status.HTTP_201_CREATED)
async def create_resume(
    payload: ResumeCreate,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    if payload.resume_data is not None:
        canonical = payload.resume_data
    elif payload.sections is not None:
        canonical = legacy_sections_to_resume_data(payload.sections)
    else:
        canonical = ResumeData()

    canonical_dict = canonical.model_dump()
    # Compute hash to guard against accidental duplicate form double-submissions
    payload_fingerprint = json.dumps({"title": payload.title.strip().lower(), "data": canonical_dict}, sort_keys=True)
    content_hash = compute_content_hash(payload_fingerprint)

    duplicate = await db.resumes.find_one({"user_id": user_id, "content_hash": content_hash})
    if duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An identical resume with this title and content already exists.",
        )

    existing_count = await db.resumes.count_documents({"user_id": user_id})
    is_default = payload.is_default or (existing_count == 0)
    if is_default:
        await db.resumes.update_many({"user_id": user_id}, {"$set": {"is_default": False}})

    # Compute initial real Python ATS score
    steps = {
        "mongodb_storage": PipelineStepStatus(
            status="completed", detail="Created from scratch in MongoDB.", timestamp=now_iso
        )
    }

    doc = {
        "user_id": user_id,
        "title": payload.title.strip(),
        "target_role": payload.target_role.strip(),
        "version": "v1.0",
        "is_default": is_default,
        "source_type": "created",
        "processing_status": "completed",
        "processing_steps": {k: v.model_dump() for k, v in steps.items()},
        "content_hash": content_hash,
        "original_resume": {
            "source_type": "created",
            "created_at": now_iso,
            "snapshot_data": canonical_dict,
        },
        "original_text": "",
        "structured_resume_data": canonical_dict,
        "edited_resume": canonical_dict,
        "latest_ats_score": None,
        "created_at": now,
        "updated_at": now,
    }
    resume_id = await _insert_resume_document(db, doc, "create_resume")

    # Run real ATS, Skill Gap & Job Matching pipeline
    await execute_post_storage_pipeline(
        db=db,
        user_id=user_id,
        resume_id=resume_id,
        resume_data=canonical,
        target_role=payload.target_role.strip(),
        existing_steps=steps,
    )

    saved_doc = await _get_owned_resume_doc(db, resume_id, user_id)
    logger.info("Created resume %s for user %s", resume_id, user_id)
    return _doc_to_response(saved_doc)


# ── PHASE 1: POST /extract (Upload, Validate, Extract All Pages + OCR, Cloudinary) ──

@router.post("/extract", response_model=Phase1ExtractResponse)
async def extract_resume_document(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Phase 1 Complete Document Extraction Endpoint:
      1. Validate extension (.pdf, .docx, .doc), MIME, 10 MB limit, and file signature
      2. Detect empty, corrupted, or password-protected files
      3. Extract ALL pages preserving layout order + embedded links
      4. Run RapidOCR automatically on scanned/image-only PDF pages
      5. Archive original file to Cloudinary (when configured)
      6. Return page-by-page extracted content for user verification (NO AI/ATS/job matching)
    """
    user_id = str(current_user["_id"])
    file_bytes = await file.read()
    now_iso = datetime.now(timezone.utc).isoformat()

    try:
        file_ext, extracted = extract_complete_document(
            filename=file.filename or "",
            content_type=file.content_type,
            file_bytes=file_bytes,
        )
    except ResumeValidationError as exc:
        schedule_devops_log(
            db,
            severity="WARNING",
            module="resume_pipeline",
            event_code="RESUME_VALIDATION_FAILED",
            message="Resume validation rejected an uploaded file.",
            http_method="POST",
            route="/api/v1/resumes/extract",
            status_code=400,
            error_details={"error_type": "ResumeValidationError"},
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except ResumeExtractionError as exc:
        schedule_devops_log(
            db,
            severity="ERROR",
            module="resume_pipeline",
            event_code="RESUME_EXTRACTION_FAILED",
            message="Resume text extraction failed.",
            http_method="POST",
            route="/api/v1/resumes/extract",
            status_code=422,
            error_details={"error_type": "ResumeExtractionError"},
        )
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    schedule_devops_log(
        db,
        severity="SUCCESS",
        module="resume_pipeline",
        event_code="RESUME_EXTRACTED",
        message="Resume text extraction completed.",
        http_method="POST",
        route="/api/v1/resumes/extract",
        status_code=200,
        error_details={"file_ext": file_ext, "page_count": int(extracted.page_count or 1)},
    )

    warnings = list(extracted.warnings)

    # Archive original document to Cloudinary (non-fatal if offline/unconfigured)
    cloud_meta = upload_resume_asset(
        file_bytes=file_bytes,
        filename=file.filename or f"resume.{file_ext}",
        user_id=user_id,
    )

    dup = await db.resumes.find_one({"user_id": user_id, "content_hash": extracted.content_hash})
    duplicate_id = str(dup["_id"]) if dup else None
    if dup:
        warnings.append(
            f"A resume with identical extracted content ('{dup.get('title')}') already exists in your account."
        )

    steps: Dict[str, PipelineStepStatus] = {
        "validation": PipelineStepStatus(
            status="completed",
            detail=f"Validated .{file_ext.upper()} ({len(file_bytes)} bytes).",
            timestamp=now_iso,
        ),
        "extraction": PipelineStepStatus(
            status="completed",
            detail=(
                f"Extracted {extracted.total_words} words across {extracted.page_count} page(s) "
                f"via {extracted.extraction_method}."
            ),
            timestamp=now_iso,
        ),
        "ocr": PipelineStepStatus(
            status="completed" if extracted.ocr_pages_count > 0 else "skipped",
            detail=(
                f"OCR processed {extracted.ocr_pages_count} scanned page(s) via RapidOCR."
                if extracted.ocr_pages_count > 0
                else "All pages contained selectable native text."
            ),
            timestamp=now_iso,
        ),
        "cloudinary_storage": PipelineStepStatus(
            status="completed" if cloud_meta else "skipped",
            detail=(
                "Original file archived to Cloudinary."
                if cloud_meta
                else "Cloudinary storage skipped or unavailable."
            ),
            timestamp=now_iso,
        ),
        "verification": PipelineStepStatus(
            status="pending",
            detail="Awaiting user verification of extracted pages before saving to MongoDB.",
        ),
    }

    base_name = (file.filename or "Uploaded Resume").rsplit(".", 1)[0].replace("_", " ").replace("-", " ").strip()
    suggested_title = (title or base_name or "Uploaded Resume")[:180]

    original_meta = OriginalResumeMetadata(
        source_type="uploaded",
        filename=file.filename,
        content_type=file.content_type,
        file_size_bytes=len(file_bytes),
        uploaded_at=now_iso,
        cloudinary_url=cloud_meta.get("url") if cloud_meta else None,
        cloudinary_public_id=cloud_meta.get("public_id") if cloud_meta else None,
    )

    return Phase1ExtractResponse(
        suggested_title=suggested_title,
        file_format=file_ext.upper(),
        original_resume=original_meta,
        original_text=extracted.original_text,
        pages=extracted.pages,
        page_count=extracted.page_count,
        total_chars=extracted.total_chars,
        total_words=extracted.total_words,
        ocr_pages_count=extracted.ocr_pages_count,
        extraction_method=extracted.extraction_method,
        content_hash=extracted.content_hash,
        warnings=warnings,
        processing_steps=steps,
        duplicate_existing_id=duplicate_id,
    )


@router.post("/extract/confirm", response_model=ResumeResponse, status_code=status.HTTP_201_CREATED)
async def confirm_phase1_extracted_resume(
    payload: Phase1ConfirmRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Phase 1 Storage Confirmation:
      Preserves original_resume (including Cloudinary URL), complete original_text,
      page-by-page layout array (`pages`), and creates an editable baseline copy (`edited_resume`)
      in MongoDB without triggering AI analysis, ATS scoring, or job matching.
    """
    user_id = str(current_user["_id"])
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    if payload.content_hash:
        duplicate = await db.resumes.find_one(
            {"user_id": user_id, "content_hash": payload.content_hash}
        )
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Duplicate resume detected: '{duplicate.get('title')}' already holds this exact document.",
            )

    existing_count = await db.resumes.count_documents({"user_id": user_id})
    is_default = payload.is_default or (existing_count == 0)
    if is_default:
        await db.resumes.update_many({"user_id": user_id}, {"$set": {"is_default": False}})

    steps = dict(payload.processing_steps)
    steps["verification"] = PipelineStepStatus(
        status="completed", detail="User verified extracted content.", timestamp=now_iso
    )
    steps["mongodb_storage"] = PipelineStepStatus(
        status="completed",
        detail=f"Preserved {payload.page_count} page(s) and {payload.total_chars} chars in MongoDB.",
        timestamp=now_iso,
    )

    # Create non-AI deterministic structure baseline only for TipTap editor readiness
    baseline_structured = deterministic_resume_parser(payload.original_text).model_dump()
    original_meta_dict = payload.original_resume.model_dump()
    original_meta_dict["snapshot_data"] = baseline_structured

    doc = {
        "user_id": user_id,
        "title": payload.title.strip(),
        "target_role": "",
        "version": "v1.0",
        "is_default": is_default,
        "source_type": "uploaded",
        "processing_status": "extracted",
        "processing_steps": {k: v.model_dump() for k, v in steps.items()},
        "content_hash": payload.content_hash,
        "original_resume": original_meta_dict,
        "original_text": payload.original_text,
        "pages": [p.model_dump() for p in payload.pages],
        "page_count": payload.page_count,
        "total_chars": payload.total_chars,
        "total_words": payload.total_words,
        "ocr_pages_count": payload.ocr_pages_count,
        "extraction_method": payload.extraction_method,
        "structured_resume_data": baseline_structured,
        "edited_resume": baseline_structured,
        "latest_ats_score": None,
        "phase2_status": "pending",
        "phase2_approved": False,
        "phase2_approved_at": None,
        "phase2_stages": [s.model_dump() for s in build_initial_phase2_stages()],
        "phase2_parsed_data": None,
        "phase2_source_mapping": [],
        "phase2_verification_report": None,
        "phase2_user_resolved_ids": [],
        "phase2_error": None,
        "created_at": now,
        "updated_at": now,
    }

    resume_id = await _insert_resume_document(db, doc, "phase1_extract_confirm")
    saved_doc = await _get_owned_resume_doc(db, resume_id, user_id)
    logger.info("Phase 1 stored extracted resume %s (%d pages) for user %s", resume_id, payload.page_count, user_id)
    return _doc_to_response(saved_doc)


# ── POST /upload (extract & AI parse for user review) ──────────────────────────

@router.post("/upload", response_model=UploadParsePreviewResponse)
async def upload_and_parse_resume(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    target_role: Optional[str] = Form(""),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Pipeline Stage 1-6:
      Upload -> Validation -> Extraction (PyMuPDF/python-docx) -> Normalization
      -> AI Parsing (Gemini->Groq->OpenRouter) -> Pydantic Validation.
    Returns structured JSON + normalized text for user verification BEFORE saving to MongoDB.
    """
    user_id = str(current_user["_id"])
    file_bytes = await file.read()

    try:
        parsed = await parse_resume_file_pipeline(
            filename=file.filename or "",
            content_type=file.content_type,
            file_bytes=file_bytes,
            gateway=ai_gateway,
        )
    except ResumeValidationError as exc:
        schedule_devops_log(
            db,
            severity="WARNING",
            module="resume_pipeline",
            event_code="RESUME_UPLOAD_VALIDATION_FAILED",
            message="Resume upload validation failed.",
            http_method="POST",
            route="/api/v1/resumes/upload",
            status_code=400,
            error_details={"error_type": "ResumeValidationError"},
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except ResumeExtractionError as exc:
        schedule_devops_log(
            db,
            severity="ERROR",
            module="resume_pipeline",
            event_code="RESUME_UPLOAD_EXTRACTION_FAILED",
            message="Resume upload extraction failed.",
            http_method="POST",
            route="/api/v1/resumes/upload",
            status_code=422,
            error_details={"error_type": "ResumeExtractionError"},
        )
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    # Check if user already uploaded identical content
    dup = await db.resumes.find_one({"user_id": user_id, "content_hash": parsed["content_hash"]})
    duplicate_id = str(dup["_id"]) if dup else None
    if dup:
        parsed["warnings"].append(
            f"A resume with identical extracted text ('{dup.get('title')}') is already in your portfolio."
        )

    base_name = (file.filename or "Uploaded Resume").rsplit(".", 1)[0].replace("_", " ").replace("-", " ").strip()
    suggested_title = (title or base_name or "Uploaded Resume")[:180]

    original_meta = OriginalResumeMetadata(
        source_type="uploaded",
        filename=file.filename,
        content_type=file.content_type,
        file_size_bytes=len(file_bytes),
        uploaded_at=datetime.now(timezone.utc).isoformat(),
    )

    return UploadParsePreviewResponse(
        suggested_title=suggested_title,
        target_role=(target_role or "").strip(),
        original_resume=original_meta,
        original_text=parsed["original_text"],
        structured_resume_data=parsed["structured_resume_data"],
        content_hash=parsed["content_hash"],
        ai_provider_used=parsed["ai_provider_used"],
        ai_fallback_used=parsed["ai_fallback_used"],
        warnings=parsed["warnings"],
        processing_steps=parsed["processing_steps"],
        duplicate_existing_id=duplicate_id,
    )


# ── POST /upload/confirm (finalize reviewed upload & run pipeline) ─────────────

@router.post("/upload/confirm", response_model=ResumeResponse, status_code=status.HTTP_201_CREATED)
async def confirm_uploaded_resume(
    payload: UploadConfirmRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Pipeline Stage 7-11:
      User Review Verified -> MongoDB Storage -> ATS Analysis -> Skill Gap Analysis -> Job Matching.
    """
    user_id = str(current_user["_id"])
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    # Prevent duplicate resume uploads for the same user
    if payload.content_hash:
        duplicate = await db.resumes.find_one(
            {"user_id": user_id, "content_hash": payload.content_hash}
        )
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Duplicate resume detected: '{duplicate.get('title')}' already contains this uploaded document.",
            )

    existing_count = await db.resumes.count_documents({"user_id": user_id})
    is_default = payload.is_default or (existing_count == 0)
    if is_default:
        await db.resumes.update_many({"user_id": user_id}, {"$set": {"is_default": False}})

    steps = dict(payload.processing_steps)
    steps["user_review"] = PipelineStepStatus(
        status="completed", detail="User reviewed and verified extracted data.", timestamp=now_iso
    )
    steps["mongodb_storage"] = PipelineStepStatus(
        status="completed", detail="Stored original_text, structured_resume_data, and edited_resume.", timestamp=now_iso
    )

    structured_dict = payload.structured_resume_data.model_dump()
    edited_dict = payload.edited_resume.model_dump()
    original_meta_dict = payload.original_resume.model_dump()
    original_meta_dict["snapshot_data"] = structured_dict

    doc = {
        "user_id": user_id,
        "title": payload.title.strip(),
        "target_role": payload.target_role.strip(),
        "version": "v1.0",
        "is_default": is_default,
        "source_type": "uploaded",
        "processing_status": "reviewed",
        "processing_steps": {k: v.model_dump() for k, v in steps.items()},
        "content_hash": payload.content_hash,
        "original_resume": original_meta_dict,
        "original_text": payload.original_text,
        "structured_resume_data": structured_dict,
        "edited_resume": edited_dict,
        "latest_ats_score": None,
        "created_at": now,
        "updated_at": now,
    }

    resume_id = await _insert_resume_document(db, doc, "upload_confirm")

    if payload.run_ats_and_matching:
        await execute_post_storage_pipeline(
            db=db,
            user_id=user_id,
            resume_id=resume_id,
            resume_data=payload.edited_resume,
            target_role=payload.target_role.strip(),
            original_text=payload.original_text,
            existing_steps=steps,
        )

    saved_doc = await _get_owned_resume_doc(db, resume_id, user_id)
    logger.info("Confirmed uploaded resume %s for user %s", resume_id, user_id)
    return _doc_to_response(saved_doc)


# ── GET /{id} ──────────────────────────────────────────────────────────────────

@router.get("/{resume_id}", response_model=ResumeResponse)
async def get_resume(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await _get_owned_resume_doc(db, resume_id, str(current_user["_id"]))
    return _doc_to_response(doc)


# ── PUT /{id} (update edited_resume only — never overwrites original fields) ──

@router.put("/{resume_id}", response_model=ResumeResponse)
async def update_resume(
    resume_id: str,
    payload: ResumeUpdate,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    existing = await _get_owned_resume_doc(db, resume_id, user_id)

    updates: Dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
    if payload.title is not None:
        updates["title"] = payload.title.strip()
    if payload.target_role is not None:
        updates["target_role"] = payload.target_role.strip()
    if payload.version is not None:
        updates["version"] = payload.version.strip()

    if payload.edited_resume is not None:
        updates["edited_resume"] = payload.edited_resume.model_dump()
    elif payload.sections is not None:
        updates["edited_resume"] = legacy_sections_to_resume_data(payload.sections).model_dump()

    # Bump patch version automatically if caller didn't override version & save version snapshot
    if payload.version is None and payload.edited_resume is not None:
        curr_ver = str(existing.get("version") or "v1.0")
        m = re.match(r"^v?(\d+)\.(\d+)$", curr_ver)
        if m:
            updates["version"] = f"v{m.group(1)}.{int(m.group(2)) + 1}"

    if payload.edited_resume is not None:
        prev_snapshot = ResumeVersionSnapshot(
            version=str(existing.get("version") or "v1.0"),
            title=str(existing.get("title") or "Untitled Resume"),
            target_role=str(existing.get("target_role") or ""),
            edited_resume=_extract_edited_resume_data(existing),
            note=f"Snapshot before updating to {updates.get('version', existing.get('version', 'v1.0'))}",
            created_at=datetime.now(timezone.utc).isoformat(),
        ).model_dump()
        history = list(existing.get("version_history") or [])
        history.insert(0, prev_snapshot)
        updates["version_history"] = history[:25]

    result = await db.resumes.find_one_and_update(
        {"_id": _resolve_id(resume_id), "user_id": user_id},
        {"$set": updates},
        return_document=True,
    )
    if not result:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    return _doc_to_response(result)


# ── DELETE /{id} ───────────────────────────────────────────────────────────────

@router.delete("/{resume_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_resume(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    oid = _resolve_id(resume_id)
    result = await db.resumes.delete_one({"_id": oid, "user_id": user_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")

    # Clean up scoped derived analyses
    await db.ats_analysis.delete_many({"resume_id": resume_id, "user_id": user_id})
    await db.skill_gaps.delete_many({"resume_id": resume_id, "user_id": user_id})


# ── POST /{id}/duplicate ───────────────────────────────────────────────────────

@router.post("/{resume_id}/duplicate", response_model=ResumeResponse, status_code=status.HTTP_201_CREATED)
async def duplicate_resume(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    source = await _get_owned_resume_doc(db, resume_id, user_id)
    edited_data = _extract_edited_resume_data(source)
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    new_title = f"{source.get('title', 'Resume')} (Copy)"[:180]
    copy_hash = compute_content_hash(f"{new_title}:{now_iso}:{resume_id}")

    doc = {
        "user_id": user_id,
        "title": new_title,
        "target_role": source.get("target_role", ""),
        "version": "v1.0",
        "is_default": False,
        "source_type": "duplicated",
        "processing_status": "completed",
        "processing_steps": {
            "mongodb_storage": PipelineStepStatus(
                status="completed", detail=f"Duplicated from resume {resume_id}.", timestamp=now_iso
            ).model_dump()
        },
        "content_hash": copy_hash,
        "original_resume": {
            "source_type": "duplicated",
            "duplicated_from_id": resume_id,
            "created_at": now_iso,
            "snapshot_data": edited_data.model_dump(),
        },
        "original_text": source.get("original_text", ""),
        "structured_resume_data": source.get("structured_resume_data") or edited_data.model_dump(),
        "edited_resume": edited_data.model_dump(),
        "latest_ats_score": source.get("latest_ats_score"),
        "created_at": now,
        "updated_at": now,
    }
    new_id = await _insert_resume_document(db, doc, "duplicate_resume")
    saved = await _get_owned_resume_doc(db, new_id, user_id)
    return _doc_to_response(saved)


# ── POST /{id}/set-default ─────────────────────────────────────────────────────

@router.post("/{resume_id}/set-default", response_model=ResumeResponse)
async def set_default_resume(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    await _get_owned_resume_doc(db, resume_id, user_id)

    await db.resumes.update_many({"user_id": user_id}, {"$set": {"is_default": False}})
    updated = await db.resumes.find_one_and_update(
        {"_id": _resolve_id(resume_id), "user_id": user_id},
        {"$set": {"is_default": True, "updated_at": datetime.now(timezone.utc)}},
        return_document=True,
    )
    return _doc_to_response(updated)


# ── POST /{id}/ats-analyze & GET /{id}/ats-analysis ───────────────────────────

@router.post("/{resume_id}/ats-analyze", response_model=ATSAnalysisResponse)
async def run_ats_analysis(
    resume_id: str,
    payload: Optional[ATSAnalyzeRequest] = None,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    edited_data = _extract_edited_resume_data(doc)

    target_role = (payload.target_role if payload and payload.target_role is not None else doc.get("target_role", ""))
    job_description = payload.job_description if payload else None

    summary = await execute_post_storage_pipeline(
        db=db,
        user_id=user_id,
        resume_id=resume_id,
        resume_data=edited_data,
        target_role=target_role,
        original_text=doc.get("original_text", ""),
        job_description=job_description,
        existing_steps={
            k: PipelineStepStatus.model_validate(v)
            for k, v in (doc.get("processing_steps") or {}).items()
            if isinstance(v, dict)
        },
    )
    if summary.ats_analysis is None:
        schedule_devops_log(
            db,
            severity="ERROR",
            module="ats",
            event_code="ATS_ANALYSIS_FAILED",
            message="ATS analysis failed to produce a result.",
            http_method="POST",
            route="/api/v1/resumes/{resume_id}/ats-analyze",
            status_code=500,
        )
        raise HTTPException(status_code=500, detail="ATS analysis failed to produce a result.")
    return summary.ats_analysis


@router.get("/{resume_id}/ats-analysis", response_model=Optional[ATSAnalysisResponse])
async def get_latest_ats_analysis(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    await _get_owned_resume_doc(db, resume_id, user_id)
    ats_doc = await db.ats_analysis.find_one(
        {"resume_id": resume_id, "user_id": user_id},
        sort=[("created_at", -1)],
    )
    if not ats_doc:
        return None
    return _ats_doc_to_response(ats_doc)


# ── POST /{id}/ai-assist (Before/After Section Improvement + Safety Guard) ───

_ACTION_INSTRUCTIONS: Dict[str, str] = {
    "improve_writing": "Improve grammar, sentence flow, clarity, and professional tone while keeping every fact accurate.",
    "make_professional": "Transform informal phrasing into polished executive/engineering language without changing meaning.",
    "improve_bullets": "Rewrite bullet points using strong action verbs and crisp structure without inventing metrics.",
    "simplify_content": "Make sentences clear, readable, and direct while preserving all technical details.",
    "improve_summary": "Craft a concise 2-3 sentence professional summary grounded strictly in verified facts from the candidate resume context.",
    "improve_project": "Improve presentation of the project description and highlight only technologies present in the candidate input/resume.",
    "improve_experience": "Strengthen impact and ownership of the work experience wording using only facts from the original text.",
    "action_verbs": "Replace weak or passive openings (like 'worked on', 'helped with') with strong, accurate action verbs.",
    "grammar_correction": "Fix spelling, punctuation, and grammatical errors cleanly without adding new claims.",
    "conciseness": "Remove redundant words and filler phrases while retaining every technical fact, tool, and number.",
}

_AI_ASSIST_SYSTEM_PROMPT = """You are an ethical, zero-fabrication Career & Resume Writing Assistant.
Improve ONLY the provided resume section text according to the user's action/instruction.

STRICT RULES:
1. NEVER invent companies, dates, degrees, certifications, tools/skills, percentages, dollar figures, user counts, or achievements not present in the original content or verified candidate profile.
2. If suggesting a placeholder where an outcome could be quantified, write [X%] rather than guessing a real number.
3. Preserve meaning completely; NEVER drop verified dates, employers, or skills unless the user asked to trim redundancy.
4. Return valid JSON ONLY with keys:
{
  "suggested_content": "<HTML formatted with <p> and/or <ul><li><p>...</p></li></ul> ready for TipTap editor>",
  "rationale": "<1-2 concise sentences explaining why this phrasing improves ATS clarity>",
  "requires_user_input": false
}"""


def _verify_ai_assist_safety(
    suggested_html: str,
    original_content: str,
    doc: dict,
) -> tuple[str, bool, List[str]]:
    """
    Deterministic Phase 4 Safety Guard:
    Detects any newly invented percentages, dollar/rupee figures, or metric multipliers in AI output
    that do not exist in `original_content` or the user's verified resume corpus, strips unverified numbers
    to `[verify metric]`, and flags `requires_user_input=True`.
    """
    warnings: List[str] = []
    requires_input = False

    # Build verified reference corpus
    edited_raw = json.dumps(doc.get("edited_resume") or {})
    source_corpus = f"{original_content} {doc.get('original_text', '')} {edited_raw}".lower()

    # Check placeholders like [X%] or [verify ...]
    if re.search(r"\[[^\]]*(?:x%|metric|number|count|verify)[^\]]*\]", suggested_html, re.I):
        requires_input = True
        warnings.append("Suggestion includes a metric placeholder requiring your confirmed figure before saving.")

    # Check invented metric claims: percentages (e.g. 40%), currency ($50k), scale (10,000+ / 5x / 200ms)
    metric_pattern = re.compile(r"(\b\d+(?:\.\d+)?%|\$\s?\d+(?:,\d+)*(?:[kmb])?|₹\s?\d+(?:,\d+)*|\b\d+(?:\.\d+)?\s*(?:x|ms)\b)", re.I)
    sanitized_html = suggested_html
    for match in metric_pattern.finditer(suggested_html):
        token = match.group(0).strip()
        if token.lower() not in source_corpus:
            requires_input = True
            warnings.append(f"Removed unverified metric '{token}' invented by AI (not in your original resume).")
            sanitized_html = sanitized_html.replace(token, "[X%]")

    return sanitized_html, requires_input, warnings


@router.post("/{resume_id}/ai-assist", response_model=AIAssistResponse)
async def ai_improve_resume_section(
    resume_id: str,
    payload: AIAssistRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Uses Gemini -> Groq -> OpenRouter to suggest improvements for a resume section.
    Enforces strict anti-fabrication metric verification and NEVER auto-overwrites DB.
    """
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    edited_data = _extract_edited_resume_data(doc)
    effective_role = payload.target_role or doc.get("target_role") or edited_data.personal_info.headline or "Candidate"

    preset_guide = _ACTION_INSTRUCTIONS.get(payload.action_type, "")
    combined_instruction = (
        f"{preset_guide} Additional user instruction: {payload.instruction}"
        if preset_guide and payload.action_type != "custom"
        else payload.instruction
    )

    verified_context = ""
    if payload.action_type in ("improve_summary", "improve_project", "improve_experience") or payload.section_type in ("summary", "objective"):
        verified_skills = ", ".join(edited_data.technical_skills.flattened_unique()[:25])
        verified_edus = "; ".join(f"{e.degree} at {e.institution}" for e in edited_data.education if e.institution or e.degree)
        verified_projs = "; ".join(p.name for p in edited_data.projects if p.name)
        verified_context = (
            f"\nVERIFIED CANDIDATE FACTS (Use ONLY if needed, NEVER invent beyond these):\n"
            f"- Verified Skills: {verified_skills or 'None'}\n"
            f"- Verified Education: {verified_edus or 'None'}\n"
            f"- Verified Projects: {verified_projs or 'None'}\n"
        )

    user_prompt = (
        f"SECTION TYPE: {payload.section_type}\n"
        f"ACTION TYPE: {payload.action_type}\n"
        f"TARGET ROLE: {effective_role}\n"
        f"INSTRUCTION: {combined_instruction}\n"
        f"{verified_context}\n"
        f"ORIGINAL CONTENT:\n{payload.content}"
    )

    try:
        raw_json, ai_res = await ai_gateway.generate_json(
            system_prompt=_AI_ASSIST_SYSTEM_PROMPT,
            user_prompt=user_prompt,
        )
    except AIGatewayUnavailableError as exc:
        schedule_devops_log(
            db,
            severity="ERROR",
            module="ai_gateway",
            event_code="RESUME_AI_ASSIST_UNAVAILABLE",
            message="Resume AI assist unavailable because all AI providers failed.",
            http_method="POST",
            route="/api/v1/resumes/{resume_id}/ai-assist",
            status_code=503,
            error_details={"error_type": "AIGatewayUnavailableError"},
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "AI Resume Assistant is temporarily unavailable because no AI provider "
                "(Gemini, Groq, or OpenRouter) succeeded. Your resume content was not altered. "
                f"Details: {exc}"
            ),
        )

    suggested = str(raw_json.get("suggested_content") or "").strip()
    rationale = str(raw_json.get("rationale") or "Refined phrasing for clarity and ATS strength.").strip()
    model_req_input = bool(raw_json.get("requires_user_input", False))

    if not suggested:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI provider returned an empty suggestion. Original content preserved.",
        )

    safe_suggested, guard_req_input, safety_warnings = _verify_ai_assist_safety(
        suggested_html=suggested,
        original_content=payload.content,
        doc=doc,
    )

    return AIAssistResponse(
        section_type=payload.section_type,
        item_id=payload.item_id,
        action_type=payload.action_type,
        original_content=payload.content,
        suggested_content=safe_suggested,
        rationale=rationale,
        provider_used=f"{ai_res.provider} ({ai_res.model})",
        requires_user_input=model_req_input or guard_req_input,
        safety_warnings=safety_warnings,
    )


@router.post("/{resume_id}/ai-assist/decision", response_model=List[AIModificationRecord])
async def record_ai_assist_decision(
    resume_id: str,
    payload: AIDecisionRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Log user's Accept / Edit Manually / Reject decision on an AI suggestion."""
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)

    record = AIModificationRecord(
        section_type=payload.section_type,
        item_id=payload.item_id,
        action_type=payload.action_type,
        original_value=payload.original_value,
        suggested_value=payload.suggested_value,
        accepted_value=payload.accepted_value,
        modification_source=payload.modification_source,
        approval_status=payload.approval_status,
        timestamp=datetime.now(timezone.utc).isoformat(),
    ).model_dump()

    history = list(doc.get("ai_modification_history") or [])
    history.insert(0, record)
    history = history[:50]

    await db.resumes.update_one(
        {"_id": _resolve_id(resume_id), "user_id": user_id},
        {"$set": {"ai_modification_history": history, "updated_at": datetime.now(timezone.utc)}},
    )
    return [AIModificationRecord.model_validate(h) for h in history]


@router.get("/{resume_id}/versions", response_model=List[ResumeVersionSnapshot])
async def list_resume_versions(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Return previous saved editor snapshots for restoring earlier resume versions."""
    doc = await _get_owned_resume_doc(db, resume_id, str(current_user["_id"]))
    return [ResumeVersionSnapshot.model_validate(v) for v in (doc.get("version_history") or [])]


@router.post("/{resume_id}/versions/{version_id}/restore", response_model=ResumeResponse)
async def restore_resume_version(
    resume_id: str,
    version_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Restore an earlier saved editor version snapshot without altering original Phase 1/2 records.
    Also pushes current state into `version_history` so the restore itself is undoable.
    """
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    history = list(doc.get("version_history") or [])
    target = next((v for v in history if v.get("version_id") == version_id), None)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version snapshot not found.")

    now = datetime.now(timezone.utc)
    curr_snapshot = ResumeVersionSnapshot(
        version=str(doc.get("version") or "v1.0"),
        title=str(doc.get("title") or "Untitled Resume"),
        target_role=str(doc.get("target_role") or ""),
        edited_resume=_extract_edited_resume_data(doc),
        note=f"Auto-snapshot before restoring {target.get('version')}",
        created_at=now.isoformat(),
    ).model_dump()
    history.insert(0, curr_snapshot)

    curr_ver = str(doc.get("version") or "v1.0")
    m = re.match(r"^v?(\d+)\.(\d+)$", curr_ver)
    next_ver = f"v{m.group(1)}.{int(m.group(2)) + 1}" if m else f"{curr_ver}.1"

    updated = await db.resumes.find_one_and_update(
        {"_id": _resolve_id(resume_id), "user_id": user_id},
        {
            "$set": {
                "edited_resume": target["edited_resume"],
                "title": target.get("title") or doc.get("title"),
                "target_role": target.get("target_role", doc.get("target_role", "")),
                "version": next_ver,
                "version_history": history[:25],
                "updated_at": now,
            }
        },
        return_document=True,
    )
    return _doc_to_response(updated)


# ── GET & POST /{id}/pipeline (ATS + Skill Gap + Job Matching) ────────────────

@router.post("/{resume_id}/pipeline", response_model=PipelineSummaryResponse)
async def run_full_resume_pipeline(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    edited_data = _extract_edited_resume_data(doc)
    existing_steps = {
        k: PipelineStepStatus.model_validate(v)
        for k, v in (doc.get("processing_steps") or {}).items()
        if isinstance(v, dict)
    }
    return await execute_post_storage_pipeline(
        db=db,
        user_id=user_id,
        resume_id=resume_id,
        resume_data=edited_data,
        target_role=doc.get("target_role", ""),
        original_text=doc.get("original_text", ""),
        existing_steps=existing_steps,
    )


@router.get("/{resume_id}/pipeline", response_model=PipelineSummaryResponse)
async def get_resume_pipeline_summary(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    edited_data = _extract_edited_resume_data(doc)

    ats_doc = await db.ats_analysis.find_one(
        {"resume_id": resume_id, "user_id": user_id},
        sort=[("created_at", -1)],
    )
    ats_res = _ats_doc_to_response(ats_doc) if ats_doc else None

    skill_gap = await run_skill_gap_analysis(
        db=db,
        user_id=user_id,
        resume_id=resume_id,
        resume_data=edited_data,
        target_role=doc.get("target_role", ""),
    )
    matched_jobs = await run_job_matching(db=db, resume_data=edited_data)

    raw_steps = doc.get("processing_steps") or {}
    parsed_steps = {
        k: PipelineStepStatus.model_validate(v)
        for k, v in raw_steps.items()
        if isinstance(v, dict)
    }

    return PipelineSummaryResponse(
        resume_id=resume_id,
        ats_analysis=ats_res,
        skill_gap=skill_gap,
        matched_jobs=matched_jobs,
        processing_steps=parsed_steps,
    )


# ── GET /{id}/download (PDF Export) ───────────────────────────────────────────

@router.get("/{resume_id}/download")
async def download_resume_pdf(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    edited_data = _extract_edited_resume_data(doc)

    pdf_bytes = generate_resume_pdf(edited_data)
    safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", doc.get("title") or "resume").strip("_") or "resume"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}.pdf"',
            "Cache-Control": "no-store",
        },
    )


# ══════════════════════════════════════════════════════════════════════════════
# PHASE 2: AI PARSING + SOURCE-TO-OUTPUT MAPPING + CONTENT VERIFICATION
# ══════════════════════════════════════════════════════════════════════════════

def _build_phase2_status_response(doc: dict) -> Phase2StatusResponse:
    approved_at = doc.get("phase2_approved_at")
    stages_raw = doc.get("phase2_stages") or [s.model_dump() for s in build_initial_phase2_stages()]
    return Phase2StatusResponse(
        resume_id=str(doc["_id"]),
        phase2_status=doc.get("phase2_status") or "pending",
        phase2_approved=bool(doc.get("phase2_approved", False)),
        phase2_approved_at=approved_at.isoformat() if hasattr(approved_at, "isoformat") else (str(approved_at) if approved_at else None),
        provider_used=doc.get("phase2_provider_used"),
        provider_attempts=doc.get("phase2_provider_attempts") or [],
        chunk_count=int(doc.get("phase2_chunk_count") or 0),
        chunks_processed=int(doc.get("phase2_chunks_processed") or 0),
        error=doc.get("phase2_error"),
        stages=[Phase2StageInfo.model_validate(s) for s in stages_raw],
    )


async def _execute_phase2_for_doc(
    db: AsyncIOMotorDatabase,
    doc: dict,
    user_id: str,
) -> Phase2StatusResponse:
    resume_id = str(doc["_id"])
    oid = _resolve_id(resume_id)

    pages = [ExtractedPage.model_validate(p) for p in (doc.get("pages") or [])]
    original_text = doc.get("original_text") or ""
    if not original_text.strip() and not pages:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No Phase 1 extracted resume content found. Please upload and extract a document first.",
        )

    total_words = int(doc.get("total_words") or len(original_text.split()))
    user_resolved_ids = list(doc.get("phase2_user_resolved_ids") or [])

    async def _stage_callback(phase_status: str, stages: List[Phase2StageInfo], extra: Dict[str, Any]) -> None:
        update_doc: Dict[str, Any] = {
            "phase2_status": phase_status,
            "processing_status": phase_status,
            "phase2_stages": [s.model_dump() for s in stages],
            "updated_at": datetime.now(timezone.utc),
            **extra,
        }
        await db.resumes.update_one({"_id": oid, "user_id": user_id}, {"$set": update_doc})

    # Mark parsing starting cleanly (clear prior error, keep Phase 1 originals immutable)
    await db.resumes.update_one(
        {"_id": oid, "user_id": user_id},
        {
            "$set": {
                "phase2_status": "parsing",
                "processing_status": "parsing",
                "phase2_approved": False,
                "phase2_error": None,
                "phase2_stages": [s.model_dump() for s in build_initial_phase2_stages()],
                "updated_at": datetime.now(timezone.utc),
            }
        },
    )

    try:
        result = await run_phase2_parsing_pipeline(
            pages=pages,
            original_text=original_text,
            total_words=total_words,
            gateway=ai_gateway,
            stage_callback=_stage_callback,
            user_resolved_ids=user_resolved_ids,
        )
    except AIGatewayUnavailableError as exc:
        logger.warning("Phase 2 AI Gateway unavailable for resume %s: %s", resume_id, exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"AI Parsing providers (Gemini, Groq, OpenRouter) failed or are unavailable: {exc}",
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI Parsing produced invalid structure: {exc}",
        )

    parsed_model: Phase2ParsedResume = result["parsed_data"]
    mappings_list: List[SourceMappingEntry] = result["source_mapping"]
    report_model: ContentVerificationReport = result["verification_report"]
    stages_list: List[Phase2StageInfo] = result["stages"]

    await db.resumes.update_one(
        {"_id": oid, "user_id": user_id},
        {
            "$set": {
                "phase2_status": "review_required",
                "processing_status": "review_required",
                "phase2_approved": False,
                "phase2_provider_used": result["provider_used"],
                "phase2_provider_attempts": result["provider_attempts"],
                "phase2_chunk_count": result["chunk_count"],
                "phase2_chunks_processed": result["chunks_processed"],
                "phase2_stages": [s.model_dump() for s in stages_list],
                "phase2_parsed_data": parsed_model.model_dump(),
                "phase2_initial_parsed_data": parsed_model.model_dump(),
                "phase2_source_mapping": [m.model_dump() for m in mappings_list],
                "phase2_verification_report": report_model.model_dump(),
                "phase3_section_reviews": {},
                "phase2_error": None,
                "updated_at": datetime.now(timezone.utc),
            }
        },
    )

    updated_doc = await _get_owned_resume_doc(db, resume_id, user_id)
    return _build_phase2_status_response(updated_doc)


_ACTIVE_PHASE2_TASKS: Dict[str, asyncio.Task] = {}


async def _run_phase2_background_safe(db: AsyncIOMotorDatabase, doc: dict, user_id: str) -> None:
    resume_id = str(doc["_id"])
    oid = doc["_id"]
    try:
        await _execute_phase2_for_doc(db, doc, user_id)
    except HTTPException as exc:
        logger.warning("Background Phase 2 parse failed for %s: %s", resume_id, exc.detail)
        await db.resumes.update_one(
            {"_id": oid, "user_id": user_id},
            {
                "$set": {
                    "phase2_status": "failed",
                    "processing_status": "failed",
                    "phase2_error": str(exc.detail)[:400],
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )
    except Exception as exc:
        logger.exception("Unexpected background Phase 2 error for %s", resume_id)
        await db.resumes.update_one(
            {"_id": oid, "user_id": user_id},
            {
                "$set": {
                    "phase2_status": "failed",
                    "processing_status": "failed",
                    "phase2_error": f"AI parsing failed ({type(exc).__name__}). Please retry.",
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )
    finally:
        _ACTIVE_PHASE2_TASKS.pop(resume_id, None)


async def _start_phase2_async(db: AsyncIOMotorDatabase, doc: dict, user_id: str) -> Phase2StatusResponse:
    resume_id = str(doc["_id"])
    existing_task = _ACTIVE_PHASE2_TASKS.get(resume_id)
    if existing_task is not None and not existing_task.done():
        return _build_phase2_status_response(doc)

    init_stages = [s.model_dump() for s in build_initial_phase2_stages()]
    now = datetime.now(timezone.utc)
    await db.resumes.update_one(
        {"_id": doc["_id"], "user_id": user_id},
        {
            "$set": {
                "phase2_status": "parsing",
                "processing_status": "parsing",
                "phase2_approved": False,
                "phase2_error": None,
                "phase2_stages": init_stages,
                "updated_at": now,
            }
        },
    )
    task = asyncio.create_task(_run_phase2_background_safe(db, doc, user_id))
    _ACTIVE_PHASE2_TASKS[resume_id] = task
    fresh_doc = await _get_owned_resume_doc(db, resume_id, user_id)
    return _build_phase2_status_response(fresh_doc)


@router.post("/{resume_id}/parse", response_model=Phase2StatusResponse)
async def start_phase2_parsing(
    resume_id: str,
    async_mode: bool = Query(False),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Run Phase 2 AI parsing + source mapping + content verification on Phase 1 extracted data."""
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    if async_mode:
        return await _start_phase2_async(db, doc, user_id)
    return await _execute_phase2_for_doc(db, doc, user_id)


@router.post("/{resume_id}/parse/retry", response_model=Phase2StatusResponse)
async def retry_phase2_parsing(
    resume_id: str,
    async_mode: bool = Query(False),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Retry or re-run Phase 2 parsing using existing Phase 1 extracted text/pages."""
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    if async_mode:
        return await _start_phase2_async(db, doc, user_id)
    return await _execute_phase2_for_doc(db, doc, user_id)


@router.get("/{resume_id}/parse-status", response_model=Phase2StatusResponse)
async def get_phase2_parse_status(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Fetch real persisted Phase 2 processing stages & status."""
    doc = await _get_owned_resume_doc(db, resume_id, str(current_user["_id"]))
    return _build_phase2_status_response(doc)


@router.get("/{resume_id}/parsed", response_model=Phase2ParsedResponse)
async def get_phase2_parsed_resume(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Return structured Phase 2 parsed JSON, section confidence scores, mapping, and verification report."""
    doc = await _get_owned_resume_doc(db, resume_id, str(current_user["_id"]))
    raw_parsed = doc.get("phase2_parsed_data")
    if not raw_parsed:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Phase 2 AI parsed data does not exist yet. Start parsing first.",
        )
    parsed = Phase2ParsedResume.model_validate(raw_parsed)
    init_raw = doc.get("phase2_initial_parsed_data")
    initial_parsed = Phase2ParsedResume.model_validate(init_raw) if init_raw else parsed
    report_raw = doc.get("phase2_verification_report")
    report = ContentVerificationReport.model_validate(report_raw) if report_raw else None
    mappings = [SourceMappingEntry.model_validate(m) for m in (doc.get("phase2_source_mapping") or [])]
    return Phase2ParsedResponse(
        resume_id=resume_id,
        phase2_status=doc.get("phase2_status") or "pending",
        phase2_approved=bool(doc.get("phase2_approved", False)),
        phase2_provider_used=doc.get("phase2_provider_used"),
        parsed_data=parsed,
        initial_parsed_data=initial_parsed,
        section_reviews=dict(doc.get("phase3_section_reviews") or {}),
        section_confidences=report.section_confidences if report else [],
        source_mapping=mappings,
        verification_report=report,
    )


@router.get("/{resume_id}/verification-report", response_model=ContentVerificationReport)
async def get_phase2_verification_report(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Return Content Coverage & Verification Report comparing original vs parsed items."""
    doc = await _get_owned_resume_doc(db, resume_id, str(current_user["_id"]))
    report_raw = doc.get("phase2_verification_report")
    if not report_raw:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content verification report is not ready yet.",
        )
    return ContentVerificationReport.model_validate(report_raw)


@router.get("/{resume_id}/missing-content", response_model=Phase2MissingContentResponse)
async def get_phase2_missing_and_unclassified(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Return missing, unclassified, ambiguous, unreadable, and potentially duplicated items for review."""
    doc = await _get_owned_resume_doc(db, resume_id, str(current_user["_id"]))
    report_raw = doc.get("phase2_verification_report")
    if not report_raw:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content verification report is not ready yet.",
        )
    report = ContentVerificationReport.model_validate(report_raw)
    parsed_raw = doc.get("phase2_parsed_data")
    parsed = Phase2ParsedResume.model_validate(parsed_raw) if parsed_raw else Phase2ParsedResume()

    return Phase2MissingContentResponse(
        resume_id=resume_id,
        missing_items=[it for it in report.items if it.category == "missing"],
        unclassified_items=[it for it in report.items if it.category == "unclassified"],
        ambiguous_items=[it for it in report.items if it.category == "ambiguous"],
        unreadable_items=[it for it in report.items if it.category == "unreadable"],
        duplicate_items=[it for it in report.items if it.category == "potentially_duplicated"],
        uncategorized_content=parsed.uncategorized_content,
    )


@router.get("/{resume_id}/source-mapping", response_model=List[SourceMappingEntry])
async def get_phase2_source_mapping(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Return full Source-to-Output mapping records with page numbers and verbatim source text."""
    doc = await _get_owned_resume_doc(db, resume_id, str(current_user["_id"]))
    return [SourceMappingEntry.model_validate(m) for m in (doc.get("phase2_source_mapping") or [])]


@router.put("/{resume_id}/parsed", response_model=Phase2ParsedResponse)
async def update_phase2_parsed_fields(
    resume_id: str,
    payload: Phase2UpdateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Update parsed structured fields and/or resolve missing/unclassified items,
    deterministically recalculating source mappings & content verification coverage.
    Never modifies original_resume or original_text.
    """
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)

    base_raw = payload.parsed_data.model_dump() if payload.parsed_data else doc.get("phase2_parsed_data")
    if not base_raw:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No Phase 2 parsed data found to update.")
    current_parsed = Phase2ParsedResume.model_validate(base_raw)

    prev_report_raw = doc.get("phase2_verification_report")
    prev_report = ContentVerificationReport.model_validate(prev_report_raw) if prev_report_raw else None
    resolved_ids = list(doc.get("phase2_user_resolved_ids") or [])

    if payload.resolutions:
        current_parsed, resolved_ids = apply_resolutions_to_parsed(
            parsed=current_parsed,
            resolutions=payload.resolutions,
            verification_report=prev_report,
            user_resolved_ids=resolved_ids,
        )

    pages = [ExtractedPage.model_validate(p) for p in (doc.get("pages") or [])]
    original_text = doc.get("original_text") or ""
    total_words = int(doc.get("total_words") or len(original_text.split()))

    effective_pages, content_units, _ = normalize_and_segment_pages(pages, original_text)
    mappings = build_source_mappings(current_parsed, effective_pages, content_units)
    report = build_content_verification_report(
        parsed=current_parsed,
        pages=effective_pages,
        content_units=content_units,
        source_mappings=mappings,
        total_words=total_words,
        user_resolved_ids=resolved_ids,
    )

    existing_reviews = dict(doc.get("phase3_section_reviews") or {})
    if payload.section_reviews:
        existing_reviews.update(payload.section_reviews)

    oid = _resolve_id(resume_id)
    await db.resumes.update_one(
        {"_id": oid, "user_id": user_id},
        {
            "$set": {
                "phase2_parsed_data": current_parsed.model_dump(),
                "phase2_source_mapping": [m.model_dump() for m in mappings],
                "phase2_verification_report": report.model_dump(),
                "phase2_user_resolved_ids": resolved_ids,
                "phase3_section_reviews": existing_reviews,
                "phase2_approved": False,  # Explicit re-approval required after edits
                "phase2_status": "review_required",
                "processing_status": "review_required",
                "updated_at": datetime.now(timezone.utc),
            }
        },
    )

    init_raw = doc.get("phase2_initial_parsed_data")
    initial_parsed = Phase2ParsedResume.model_validate(init_raw) if init_raw else current_parsed

    return Phase2ParsedResponse(
        resume_id=resume_id,
        phase2_status="review_required",
        phase2_approved=False,
        phase2_provider_used=doc.get("phase2_provider_used"),
        parsed_data=current_parsed,
        initial_parsed_data=initial_parsed,
        section_reviews=existing_reviews,
        section_confidences=report.section_confidences,
        source_mapping=mappings,
        verification_report=report,
    )


@router.post("/{resume_id}/parse/approve", response_model=ResumeResponse)
async def approve_phase2_parsed_resume(
    resume_id: str,
    payload: Optional[Phase2ApproveRequest] = None,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Explicit User Approval of Phase 2 parsed resume data:
      Saves user-approved structured data into `structured_resume_data` and `edited_resume`
      (canonical ResumeData), marks `phase2_approved=True` & `processing_status="completed"`,
      and preserves Phase 1 `original_resume`, `original_text`, and `pages` untouched.
      Does NOT trigger ATS scoring or job matching (Phase 2 rule).
    """
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)

    raw_parsed = (
        payload.parsed_data.model_dump()
        if payload and payload.parsed_data is not None
        else doc.get("phase2_parsed_data")
    )
    if not raw_parsed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot approve before Phase 2 parsing completes.",
        )

    approved_parsed = Phase2ParsedResume.model_validate(raw_parsed)
    existing_fmt = (doc.get("edited_resume") or {}).get("formatting")
    canonical = phase2_to_canonical_resume_data(approved_parsed, existing_formatting=existing_fmt)
    canonical_dict = canonical.model_dump()

    now = datetime.now(timezone.utc)
    oid = _resolve_id(resume_id)
    existing_reviews = dict(doc.get("phase3_section_reviews") or {})
    if payload and payload.section_reviews:
        existing_reviews.update(payload.section_reviews)

    await db.resumes.update_one(
        {"_id": oid, "user_id": user_id},
        {
            "$set": {
                "phase2_parsed_data": approved_parsed.model_dump(),
                "phase3_section_reviews": existing_reviews,
                "phase2_approved": True,
                "phase2_approved_at": now,
                "phase2_status": "completed",
                "processing_status": "completed",
                "structured_resume_data": canonical_dict,
                "edited_resume": canonical_dict,
                "updated_at": now,
            }
        },
    )

    saved = await _get_owned_resume_doc(db, resume_id, user_id)
    logger.info("User %s explicitly approved Phase 2 parsed data for resume %s", user_id, resume_id)
    return _doc_to_response(saved)


# ══════════════════════════════════════════════════════════════════════════════
# PHASE 5: MULTI-PAGE PDF / DOCX GENERATION STUDIO & VERIFICATION
# ══════════════════════════════════════════════════════════════════════════════

_GENERATED_DOCS_ROOT = Path(__file__).resolve().parents[4] / "generated_docs"


def _build_initial_gen_stages() -> List[DocumentGenerationStage]:
    return [
        DocumentGenerationStage(key="preparing_data", label="Preparing resume data", status="pending"),
        DocumentGenerationStage(key="applying_template", label="Applying template", status="pending"),
        DocumentGenerationStage(key="calculating_layout", label="Calculating page layout", status="pending"),
        DocumentGenerationStage(key="generating_pdf", label="Generating PDF", status="pending"),
        DocumentGenerationStage(key="generating_docx", label="Generating DOCX", status="pending"),
        DocumentGenerationStage(key="verifying_documents", label="Verifying generated documents", status="pending"),
    ]


def _make_owner_filenames(resume_data: ResumeData, fallback_title: str) -> tuple[str, str]:
    candidate_name = (resume_data.personal_info.full_name or "").strip() or fallback_title or "Resume"
    safe = re.sub(r"[^A-Za-z0-9]+", "_", candidate_name).strip("_") or "Resume"
    return f"{safe}_Resume.pdf", f"{safe}_Resume.docx"


def _doc_meta_from_mongo(d: dict) -> GeneratedDocumentMetadata:
    created = d.get("created_at")
    ver_rep = d.get("verification_report")
    return GeneratedDocumentMetadata(
        document_id=str(d.get("document_id") or d.get("_id")),
        resume_id=str(d["resume_id"]),
        user_id=str(d["user_id"]),
        resume_version=str(d.get("resume_version") or "v1.0"),
        template_id=str(d.get("template_id") or "ats-friendly"),
        formats_available=d.get("formats_available") or ["pdf", "docx"],
        pdf_filename=str(d.get("pdf_filename") or "Resume.pdf"),
        docx_filename=str(d.get("docx_filename") or "Resume.docx"),
        page_count=int(d.get("page_count") or 1),
        pdf_size_bytes=int(d.get("pdf_size_bytes") or 0),
        docx_size_bytes=int(d.get("docx_size_bytes") or 0),
        customization=FormattingConfig.model_validate(d.get("customization") or {}),
        section_order=d.get("section_order") or [],
        verification_status=str(d.get("verification_status") or "pending"),  # type: ignore[arg-type]
        verification_report=DocumentVerificationReport.model_validate(ver_rep) if ver_rep else None,
        created_at=created.isoformat() if hasattr(created, "isoformat") else str(created),
    )


@router.put("/{resume_id}/customization", response_model=ResumeResponse)
async def save_resume_customization(
    resume_id: str,
    payload: DocumentCustomizationRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Save template preferences, typography, colors, margins, and section ordering."""
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    edited_data = _extract_edited_resume_data(doc)
    edited_data.formatting = payload.formatting
    if payload.section_order:
        edited_data.section_order = payload.section_order

    updated = await db.resumes.find_one_and_update(
        {"_id": _resolve_id(resume_id), "user_id": user_id},
        {
            "$set": {
                "edited_resume": edited_data.model_dump(),
                "updated_at": datetime.now(timezone.utc),
            }
        },
        return_document=True,
    )
    return _doc_to_response(updated)


@router.post("/{resume_id}/documents/preview-live", response_model=DocumentPreviewResponse)
async def preview_live_document(
    resume_id: str,
    payload: Optional[DocumentCustomizationRequest] = None,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Render live A4 multi-page PNG previews directly from ReportLab PDF output + PyMuPDF."""
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    resume_data = _extract_edited_resume_data(doc)
    if payload:
        resume_data.formatting = payload.formatting
        if payload.section_order:
            resume_data.section_order = payload.section_order

    pdf_bytes = generate_resume_pdf(resume_data)
    page_count, page_uris = render_pdf_pages_as_png_data_uris(pdf_bytes, zoom=1.35)
    pdf_name, docx_name = _make_owner_filenames(resume_data, doc.get("title") or "Resume")

    return DocumentPreviewResponse(
        document_id="live-preview",
        resume_id=resume_id,
        template_id=resolve_template_spec(resume_data.formatting.template_id).template_id,
        page_count=page_count,
        pages=page_uris,
        pdf_filename=pdf_name,
        docx_filename=docx_name,
        verification_report=None,
    )


@router.get("/{resume_id}/documents/status", response_model=DocumentGenerationStatusResponse)
async def get_document_generation_status(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    latest_doc_cursor = db.generated_documents.find({"resume_id": resume_id, "user_id": user_id}).sort("created_at", -1).limit(1)
    latest_list = [d async for d in latest_doc_cursor]
    stages_raw = doc.get("phase5_generation_stages") or [s.model_dump() for s in _build_initial_gen_stages()]
    return DocumentGenerationStatusResponse(
        resume_id=resume_id,
        status=doc.get("phase5_generation_status") or "idle",
        error=doc.get("phase5_generation_error"),
        stages=[DocumentGenerationStage.model_validate(s) for s in stages_raw],
        latest_document=_doc_meta_from_mongo(latest_list[0]) if latest_list else None,
    )


@router.post("/{resume_id}/documents/generate", response_model=GeneratedDocumentMetadata, status_code=status.HTTP_201_CREATED)
async def generate_verified_documents(
    resume_id: str,
    payload: Optional[DocumentCustomizationRequest] = None,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Generate BOTH multi-page PDF and editable DOCX from the exact same approved ResumeData,
    run PyMuPDF + python-docx content verification, persist files securely & store metadata.
    """
    user_id = str(current_user["_id"])
    doc = await _get_owned_resume_doc(db, resume_id, user_id)
    if doc.get("phase5_generation_status") == "generating":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Document generation is already in progress for this resume.",
        )

    oid = _resolve_id(resume_id)
    stages = _build_initial_gen_stages()

    async def _update_stage(key: str, st: str, detail: str = "", gen_status: str = "generating", err: Optional[str] = None):
        now_iso = datetime.now(timezone.utc).isoformat()
        for s in stages:
            if s.key == key:
                s.status = st  # type: ignore[assignment]
                if detail:
                    s.detail = detail
                if st in ("completed", "failed"):
                    s.timestamp = now_iso
                break
        await db.resumes.update_one(
            {"_id": oid, "user_id": user_id},
            {
                "$set": {
                    "phase5_generation_status": gen_status,
                    "phase5_generation_error": err,
                    "phase5_generation_stages": [s.model_dump() for s in stages],
                }
            },
        )

    try:
        await _update_stage("preparing_data", "in_progress", "Loading approved resume sections.")
        resume_data = _extract_edited_resume_data(doc)
        if payload:
            resume_data.formatting = payload.formatting
            if payload.section_order:
                resume_data.section_order = payload.section_order
            await db.resumes.update_one(
                {"_id": oid, "user_id": user_id},
                {"$set": {"edited_resume": resume_data.model_dump(), "updated_at": datetime.now(timezone.utc)}},
            )
        await _update_stage("preparing_data", "completed", "Canonical resume sections loaded cleanly.")

        spec = resolve_template_spec(resume_data.formatting.template_id)
        await _update_stage("applying_template", "completed", f"Applied template '{spec.name}'.")
        await _update_stage("calculating_layout", "completed", f"A4 {resume_data.formatting.margin_size} margins, {len(resume_data.section_order)} sections.")

        await _update_stage("generating_pdf", "in_progress", "Rendering selectable multi-page PDF via ReportLab.")
        pdf_bytes = generate_resume_pdf(resume_data)
        await _update_stage("generating_pdf", "completed", f"Generated PDF ({len(pdf_bytes)} bytes).")

        await _update_stage("generating_docx", "in_progress", "Building editable Microsoft Word DOCX.")
        docx_bytes = generate_resume_docx(resume_data)
        await _update_stage("generating_docx", "completed", f"Generated DOCX ({len(docx_bytes)} bytes).")

        await _update_stage("verifying_documents", "in_progress", "Comparing PDF & DOCX extracted text against approved data.")
        ver_report = verify_generated_documents(resume_data, pdf_bytes, docx_bytes)
        await _update_stage(
            "verifying_documents",
            "completed" if ver_report.verified else "failed",
            f"Verified {ver_report.successfully_included_count}/{ver_report.total_checked_items} items across {ver_report.pdf_page_count} page(s)."
            if ver_report.verified
            else f"Verification flagged {ver_report.missing_count} missing and {ver_report.truncated_count} truncated item(s).",
            gen_status="completed",
        )
    except Exception as exc:
        logger.exception("Document generation failed for resume %s: %s", resume_id, exc)
        await _update_stage("verifying_documents", "failed", str(exc), gen_status="failed", err=str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Document generation failed: {exc}",
        )

    doc_id = uuid.uuid4().hex[:16]
    user_dir = _GENERATED_DOCS_ROOT / user_id
    user_dir.mkdir(parents=True, exist_ok=True)
    pdf_path = user_dir / f"{doc_id}.pdf"
    docx_path = user_dir / f"{doc_id}.docx"
    pdf_path.write_bytes(pdf_bytes)
    docx_path.write_bytes(docx_bytes)

    pdf_name, docx_name = _make_owner_filenames(resume_data, doc.get("title") or "Resume")
    now = datetime.now(timezone.utc)

    record = {
        "document_id": doc_id,
        "resume_id": resume_id,
        "user_id": user_id,
        "resume_version": str(doc.get("version") or "v1.0"),
        "template_id": spec.template_id,
        "formats_available": ["pdf", "docx"],
        "pdf_filename": pdf_name,
        "docx_filename": docx_name,
        "pdf_path": str(pdf_path),
        "docx_path": str(docx_path),
        "page_count": ver_report.pdf_page_count,
        "pdf_size_bytes": len(pdf_bytes),
        "docx_size_bytes": len(docx_bytes),
        "customization": resume_data.formatting.model_dump(),
        "section_order": resume_data.section_order,
        "verification_status": "verified" if ver_report.verified else "verification_failed",
        "verification_report": ver_report.model_dump(),
        "created_at": now,
    }
    await db.generated_documents.insert_one(record)
    return _doc_meta_from_mongo(record)


@router.get("/{resume_id}/documents", response_model=List[GeneratedDocumentMetadata])
async def list_generated_documents(
    resume_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """List all versioned generated documents for this resume (newest first)."""
    user_id = str(current_user["_id"])
    await _get_owned_resume_doc(db, resume_id, user_id)
    cursor = db.generated_documents.find({"resume_id": resume_id, "user_id": user_id}).sort("created_at", -1)
    return [_doc_meta_from_mongo(d) async for d in cursor]


async def _get_owned_generated_doc(
    db: AsyncIOMotorDatabase, resume_id: str, doc_id: str, user_id: str
) -> dict:
    await _get_owned_resume_doc(db, resume_id, user_id)
    record = await db.generated_documents.find_one(
        {"document_id": doc_id, "resume_id": resume_id, "user_id": user_id}
    )
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Generated document not found.")
    return record


@router.get("/{resume_id}/documents/{document_id}", response_model=GeneratedDocumentMetadata)
async def get_generated_document_metadata(
    resume_id: str,
    document_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    record = await _get_owned_generated_doc(db, resume_id, document_id, str(current_user["_id"]))
    return _doc_meta_from_mongo(record)


@router.get("/{resume_id}/documents/{document_id}/preview", response_model=DocumentPreviewResponse)
async def preview_generated_document(
    resume_id: str,
    document_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    record = await _get_owned_generated_doc(db, resume_id, document_id, str(current_user["_id"]))
    pdf_path = Path(record["pdf_path"])
    if not pdf_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Generated PDF file is missing on server.")
    pdf_bytes = pdf_path.read_bytes()
    page_count, page_uris = render_pdf_pages_as_png_data_uris(pdf_bytes, zoom=1.4)
    ver_raw = record.get("verification_report")
    return DocumentPreviewResponse(
        document_id=document_id,
        resume_id=resume_id,
        template_id=str(record.get("template_id") or "ats-friendly"),
        page_count=page_count,
        pages=page_uris,
        pdf_filename=str(record.get("pdf_filename") or "Resume.pdf"),
        docx_filename=str(record.get("docx_filename") or "Resume.docx"),
        verification_report=DocumentVerificationReport.model_validate(ver_raw) if ver_raw else None,
    )


@router.get("/{resume_id}/documents/{document_id}/download")
async def download_generated_document(
    resume_id: str,
    document_id: str,
    format: Literal["pdf", "docx"] = Query("pdf"),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Download validated PDF or DOCX exclusively for its authenticated owner."""
    record = await _get_owned_generated_doc(db, resume_id, document_id, str(current_user["_id"]))
    if format == "pdf":
        file_path = Path(record["pdf_path"])
        filename = str(record.get("pdf_filename") or "Resume.pdf")
        media_type = "application/pdf"
        expected_sig = b"%PDF-"
    else:
        file_path = Path(record["docx_path"])
        filename = str(record.get("docx_filename") or "Resume.docx")
        media_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        expected_sig = b"PK\x03\x04"

    if not file_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Generated {format.upper()} file missing.")
    content = file_path.read_bytes()
    if not content.startswith(expected_sig):
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Stored {format.upper()} failed validation.")

    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


