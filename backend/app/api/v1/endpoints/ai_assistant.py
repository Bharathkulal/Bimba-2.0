"""
app/api/v1/endpoints/ai_assistant.py
--------------------------------------
AI Career Partner endpoints backed by MongoDB (`db.ai_conversations`) and
the Gemini -> Groq -> OpenRouter AI Gateway (`ai_gateway`).

Supports:
  POST   /api/v1/ai-assistant/chat                    — send message (optional resume_id or PDF/DOCX file attachment)
  GET    /api/v1/ai-assistant/conversations           — list user's saved chat threads
  GET    /api/v1/ai-assistant/conversations/{conv_id} — fetch messages in one conversation
  DELETE /api/v1/ai-assistant/conversations/{conv_id} — delete a conversation
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pydantic import BaseModel, Field

from app.api.v1.endpoints.auth import get_current_user
from app.db.mongodb import get_database
from app.schemas.resume import ResumeData, legacy_sections_to_resume_data
from app.services.ai_service import AIGatewayUnavailableError, ai_gateway
from app.services.ats_scorer import strip_html
from app.services.resume_parser import (
    ResumeExtractionError,
    ResumeValidationError,
    extract_text_from_docx,
    extract_text_from_pdf,
    normalize_extracted_text,
    validate_uploaded_file,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ai-assistant", tags=["AI Career Assistant"])


class ChatMessageOut(BaseModel):
    id: str
    role: str  # "user" | "assistant"
    content: str
    provider: Optional[str] = None
    attachment_name: Optional[str] = None
    created_at: str


class ConversationSummaryOut(BaseModel):
    id: str
    title: str
    message_count: int
    updated_at: str
    created_at: str


class ConversationDetailOut(BaseModel):
    id: str
    title: str
    messages: List[ChatMessageOut] = Field(default_factory=list)
    updated_at: str
    created_at: str


class ChatResponseOut(BaseModel):
    conversation_id: str
    title: str
    user_message: ChatMessageOut
    assistant_message: ChatMessageOut
    provider_used: str


def _resolve_oid(val: str) -> ObjectId:
    try:
        return ObjectId(val)
    except (InvalidId, Exception):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid conversation ID.")


def _extract_resume_summary_text(doc: Optional[dict]) -> str:
    if not doc:
        return ""
    if doc.get("edited_resume"):
        rd = ResumeData.model_validate(doc["edited_resume"])
    elif doc.get("structured_resume_data"):
        rd = ResumeData.model_validate(doc["structured_resume_data"])
    else:
        rd = legacy_sections_to_resume_data(doc.get("sections") or {})

    skills = rd.technical_skills.flattened_unique()
    summary, _ = strip_html(rd.summary_html)
    exp_lines = [
        f"- {e.role} at {e.company} ({e.start_date} - {'Present' if e.current else e.end_date}): {strip_html(e.description_html)[0]}"
        for e in rd.experience[:5]
    ]
    proj_lines = [
        f"- {p.name} [{', '.join(p.tech_stack)}]: {strip_html(p.description_html)[0]}"
        for p in rd.projects[:5]
    ]
    edu_lines = [
        f"- {e.degree} {e.field_of_study} at {e.institution} ({e.end_date}, GPA: {e.gpa})"
        for e in rd.education[:3]
    ]
    parts = [
        f"Resume Title: {doc.get('title', 'Untitled')}",
        f"Target Role: {doc.get('target_role') or rd.personal_info.headline or 'Not specified'}",
        f"Latest Python ATS Score: {doc.get('latest_ats_score') if doc.get('latest_ats_score') is not None else 'Not analyzed yet'}",
        f"Candidate Name: {rd.personal_info.full_name}",
        f"Summary: {summary}",
        f"Extracted Skills: {', '.join(skills) if skills else 'None listed'}",
    ]
    if edu_lines:
        parts.append("Education:\n" + "\n".join(edu_lines))
    if exp_lines:
        parts.append("Experience:\n" + "\n".join(exp_lines))
    if proj_lines:
        parts.append("Projects:\n" + "\n".join(proj_lines))
    return "\n".join(parts)


async def _build_user_context(
    db: AsyncIOMotorDatabase,
    user: dict,
    resume_id: Optional[str] = None,
    attachment_text: str = "",
) -> str:
    user_id = str(user["_id"])
    profile = await db.user_profiles.find_one({"user_id": user_id}) or {}

    resume_doc = None
    if resume_id:
        try:
            resume_doc = await db.resumes.find_one({"_id": ObjectId(resume_id), "user_id": user_id})
        except Exception:
            resume_doc = None
    if not resume_doc:
        resume_doc = await db.resumes.find_one(
            {"user_id": user_id},
            sort=[("is_default", -1), ("updated_at", -1)],
        )

    ats_doc = None
    if resume_doc:
        ats_doc = await db.ats_analysis.find_one(
            {"user_id": user_id, "resume_id": str(resume_doc["_id"])},
            sort=[("created_at", -1)],
        )

    skill_gap_doc = None
    if resume_doc:
        skill_gap_doc = await db.skill_gaps.find_one(
            {"user_id": user_id, "resume_id": str(resume_doc["_id"])},
            sort=[("updated_at", -1)],
        )

    # Fetch top active jobs from DB so recommendations cite real postings if available
    active_jobs = [
        j async for j in db.jobs.find({"is_active": True}).sort("posted_at", -1).limit(8)
    ]

    lines = [
        "=== AUTHENTICATED USER PROFILE ===",
        f"Name: {user.get('full_name', '')}",
        f"Email: {user.get('email', '')}",
        f"Career Goals: {profile.get('career_goals') or 'Not specified'}",
        f"Career Interests: {', '.join(profile.get('career_interests') or []) or 'Not specified'}",
        f"Preferred Locations: {', '.join(profile.get('preferred_locations') or []) or 'Not specified'}",
        f"Preferred Work Mode: {profile.get('preferred_work_mode') or 'Any'}",
        f"Profile Skills: {', '.join(profile.get('skills') or []) or 'None specified'}",
    ]

    if resume_doc:
        lines.append("\n=== USER'S ACTIVE RESUME ===")
        lines.append(_extract_resume_summary_text(resume_doc))
    else:
        lines.append("\n=== USER'S ACTIVE RESUME ===\nNo resume uploaded or created yet.")

    if ats_doc:
        lines.append("\n=== LATEST PYTHON ATS ANALYSIS ===")
        lines.append(f"Overall Score: {ats_doc.get('overall_score')}/100")
        lines.append(f"Breakdown: {ats_doc.get('breakdown')}")
        lines.append(f"Missing Keywords: {', '.join(ats_doc.get('missing_keywords') or []) or 'None'}")

    if skill_gap_doc:
        lines.append("\n=== SKILL GAP SUMMARY ===")
        lines.append(f"Missing Skills: {', '.join(skill_gap_doc.get('missing_skills') or []) or 'None flagged'}")

    if active_jobs:
        lines.append("\n=== REAL ACTIVE JOBS IN DATABASE ===")
        for j in active_jobs:
            lines.append(
                f"- {j.get('title')} at {j.get('company_name')} ({j.get('job_type', 'Job')}, "
                f"{j.get('work_mode', '')}, {j.get('location', '')}) | Skills: {', '.join((j.get('skills_required') or [])[:8])}"
            )
    else:
        lines.append("\n=== REAL ACTIVE JOBS IN DATABASE ===\nNo synced jobs currently in database.")

    if attachment_text:
        lines.append("\n=== USER ATTACHED DOCUMENT TEXT ===")
        lines.append(attachment_text[:8000])

    return "\n".join(lines)


_CAREER_PARTNER_SYSTEM_PROMPT = """You are BIMBA AI — a thoughtful, concise, practical AI Career Partner helping college students and early-career engineers prepare for real placements, internships, and software/tech roles.

CAPABILITIES:
- Resume analysis and specific line-by-line improvement suggestions
- Career guidance and personalized learning roadmaps
- Job and internship search guidance tailored to the candidate's actual skills
- Mock interview preparation (behavioral + technical questions tailored to their projects/skills)
- Tailored cover letter drafting using ONLY facts from the user's actual resume/profile
- Skill gap breakdowns grounded in their current competencies

STRICT HONESTY RULES:
1. Base every critique, recommendation, and cover letter on the candidate's ACTUAL profile, resume, skills, and ATS metrics provided in the context below.
2. NEVER invent fake jobs, fake company openings, fake experience, or fake metrics. If no jobs are in the database yet, advise the user on roles suited to their stack or suggest syncing live jobs on the Jobs page.
3. If the user has not uploaded or created a resume yet and asks to analyze their resume, tell them honestly that no resume is saved yet and invite them to upload a PDF/DOCX or attach one here.
4. Format responses cleanly with Markdown headings, concise bullet points, and actionable next steps."""


@router.get("/conversations", response_model=List[ConversationSummaryOut])
async def list_conversations(
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    cursor = db.ai_conversations.find({"user_id": user_id}).sort("updated_at", -1).limit(30)
    out: List[ConversationSummaryOut] = []
    async for doc in cursor:
        msgs = doc.get("messages") or []
        out.append(
            ConversationSummaryOut(
                id=str(doc["_id"]),
                title=doc.get("title") or "Career Chat",
                message_count=len(msgs),
                created_at=doc["created_at"].isoformat(),
                updated_at=doc["updated_at"].isoformat(),
            )
        )
    return out


@router.get("/conversations/{conv_id}", response_model=ConversationDetailOut)
async def get_conversation(
    conv_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    doc = await db.ai_conversations.find_one({"_id": _resolve_oid(conv_id), "user_id": user_id})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    return ConversationDetailOut(
        id=str(doc["_id"]),
        title=doc.get("title") or "Career Chat",
        messages=[ChatMessageOut.model_validate(m) for m in (doc.get("messages") or [])],
        created_at=doc["created_at"].isoformat(),
        updated_at=doc["updated_at"].isoformat(),
    )


@router.delete("/conversations/{conv_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    conv_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    user_id = str(current_user["_id"])
    res = await db.ai_conversations.delete_one({"_id": _resolve_oid(conv_id), "user_id": user_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")


@router.post("/chat", response_model=ChatResponseOut)
async def chat_with_career_assistant(
    message: str = Form(..., min_length=1, max_length=6000),
    conversation_id: Optional[str] = Form(None),
    resume_id: Optional[str] = Form(None),
    regenerate: bool = Form(False),
    file: Optional[UploadFile] = File(None),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Send a message (with optional PDF/DOCX attachment) to the AI Career Partner.
    Persists conversation turns in MongoDB `ai_conversations` per user.
    """
    user_id = str(current_user["_id"])
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    # Optional attachment extraction (PDF / DOCX)
    attachment_text = ""
    attachment_name: Optional[str] = None
    if file is not None and file.filename:
        raw_bytes = await file.read()
        try:
            ext = validate_uploaded_file(file.filename, file.content_type, raw_bytes)
            if ext == "pdf":
                raw_txt, _ = extract_text_from_pdf(raw_bytes)
            else:
                raw_txt, _ = extract_text_from_docx(raw_bytes)
            attachment_text = normalize_extracted_text(raw_txt)
            attachment_name = file.filename
        except (ResumeValidationError, ResumeExtractionError) as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Attachment error: {exc}")

    # Load or initialize conversation
    conv_doc = None
    if conversation_id:
        conv_doc = await db.ai_conversations.find_one(
            {"_id": _resolve_oid(conversation_id), "user_id": user_id}
        )
        if not conv_doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")

    existing_messages: List[dict] = list(conv_doc.get("messages") or []) if conv_doc else []
    if regenerate and existing_messages and existing_messages[-1].get("role") == "assistant":
        existing_messages.pop()

    # Build real user context + conversation history prompt
    context_block = await _build_user_context(
        db=db,
        user=current_user,
        resume_id=resume_id,
        attachment_text=attachment_text,
    )

    history_lines = []
    for m in existing_messages[-10:]:
        role_lbl = "STUDENT" if m.get("role") == "user" else "ASSISTANT"
        history_lines.append(f"{role_lbl}: {m.get('content', '')[:1500]}")

    user_prompt_parts = [context_block]
    if history_lines:
        user_prompt_parts.append("\n=== RECENT CONVERSATION HISTORY ===\n" + "\n".join(history_lines))
    user_prompt_parts.append(f"\n=== CURRENT STUDENT REQUEST ===\n{message.strip()}")

    try:
        ai_res = await ai_gateway.generate(
            system_prompt=_CAREER_PARTNER_SYSTEM_PROMPT,
            user_prompt="\n".join(user_prompt_parts),
            expect_json=False,
        )
    except AIGatewayUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "AI Career Assistant cannot respond right now because no AI provider "
                "(Gemini, Groq, or OpenRouter) is configured or reachable. "
                f"Configure an API key in backend/.env. ({exc})"
            ),
        )

    user_msg_obj = {
        "id": ObjectId().__str__(),
        "role": "user",
        "content": message.strip(),
        "attachment_name": attachment_name,
        "created_at": now_iso,
    }
    assistant_msg_obj = {
        "id": ObjectId().__str__(),
        "role": "assistant",
        "content": ai_res.text,
        "provider": f"{ai_res.provider} ({ai_res.model})",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    if regenerate and existing_messages and existing_messages[-1].get("role") == "user":
        # Reuse previous user turn on regenerate
        user_msg_obj = existing_messages[-1]
        new_messages = existing_messages + [assistant_msg_obj]
    else:
        new_messages = existing_messages + [user_msg_obj, assistant_msg_obj]

    title = (conv_doc.get("title") if conv_doc else None) or (
        message.strip()[:52] + ("..." if len(message.strip()) > 52 else "")
    )

    if conv_doc:
        await db.ai_conversations.update_one(
            {"_id": conv_doc["_id"], "user_id": user_id},
            {"$set": {"messages": new_messages, "updated_at": now}},
        )
        final_conv_id = str(conv_doc["_id"])
    else:
        insert_res = await db.ai_conversations.insert_one({
            "user_id": user_id,
            "title": title,
            "messages": new_messages,
            "created_at": now,
            "updated_at": now,
        })
        final_conv_id = str(insert_res.inserted_id)

    return ChatResponseOut(
        conversation_id=final_conv_id,
        title=title,
        user_message=ChatMessageOut.model_validate(user_msg_obj),
        assistant_message=ChatMessageOut.model_validate(assistant_msg_obj),
        provider_used=f"{ai_res.provider} ({ai_res.model})",
    )
