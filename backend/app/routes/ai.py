"""AI Medical Assistant endpoints grounded strictly in verified medical documents."""

from __future__ import annotations

import json
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import ChatMessage, User
from app.schemas import AIChatRequest, AIChatResponse, ChatHistoryItem, SourceReference
from app.services.ai_assistant import MedicalAIAssistant
from app.services.audit import create_notification, record_audit_event

router = APIRouter(prefix="/api/ai", tags=["AI Medical Assistant"])
_assistant = MedicalAIAssistant()


@router.post("/chat", response_model=AIChatResponse)
def chat_with_medical_assistant(
    payload: AIChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        response = _assistant.answer_question(
            db=db,
            user_id=current_user.id,
            question=payload.question.strip(),
            requested_language=payload.language,
        )
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI service encountered an error processing your request.",
        ) from exc

    db.add(
        ChatMessage(
            user_id=current_user.id,
            role="user",
            content=payload.question.strip(),
            language=response.language,
            sources_json="[]",
            mode=response.mode,
        )
    )
    db.add(
        ChatMessage(
            user_id=current_user.id,
            role="assistant",
            content=response.answer,
            language=response.language,
            sources_json=json.dumps([s.model_dump() for s in response.sources]),
            mode=response.mode,
        )
    )

    should_notify_wa = (
        payload.notify_whatsapp
        if payload.notify_whatsapp is not None
        else bool(current_user.whatsapp_notifications_enabled)
    )
    should_notify_email = (
        payload.notify_email
        if payload.notify_email is not None
        else bool(current_user.email_notifications_enabled)
    )
    if should_notify_wa or should_notify_email:
        source_names = ", ".join(dict.fromkeys(s.document_name for s in response.sources))
        summary = response.answer[:900]
        if source_names:
            summary += f"\n\nSources: {source_names}"
        notif = create_notification(
            db,
            user_id=current_user.id,
            title="AI Medical Assistant Response",
            message=summary,
            notification_type="ai_assistant",
            related_entity_type="ai_chat",
            send_whatsapp=should_notify_wa,
            send_email=should_notify_email,
        )
        if should_notify_wa:
            response.whatsapp_status = notif.whatsapp_status
            response.whatsapp_detail = notif.whatsapp_error or (
                "Delivered to your WhatsApp number."
                if notif.whatsapp_status == "sent"
                else "WhatsApp number or provider credentials not configured."
            )
        if should_notify_email:
            response.email_status = notif.email_status
            response.email_detail = notif.email_error or (
                f"Delivered to {current_user.email}."
                if notif.email_status == "sent"
                else "Email SMTP credentials not configured."
            )

    record_audit_event(
        db,
        user_id=current_user.id,
        action="AI_ASSISTANT_QUERY",
        resource_type="ai_chat",
        details_summary=f"Answered query in {response.language} ({response.mode}, sources={len(response.sources)})",
    )
    db.commit()
    return response


class SendAIWhatsAppRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1500)


@router.post("/send-whatsapp")
def send_ai_response_to_whatsapp(
    payload: SendAIWhatsAppRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Send an AI Assistant summary/notification directly to the user's configured WhatsApp number."""
    if not current_user.whatsapp_number:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No WhatsApp number configured on your profile. Add one in Settings or Notifications.",
        )
    notif = create_notification(
        db,
        user_id=current_user.id,
        title="AI Medical Assistant Alert",
        message=payload.message.strip(),
        notification_type="ai_assistant",
        related_entity_type="ai_chat",
        send_whatsapp=False,
    )
    from app.services.whatsapp import send_whatsapp_message

    result = send_whatsapp_message(
        current_user.whatsapp_number,
        f"MediMemory AI Alert:\n{payload.message.strip()}",
    )
    notif.whatsapp_status = result.status
    notif.whatsapp_error = "" if result.status == "sent" else result.detail[:300]
    db.commit()
    db.refresh(notif)
    return {
        "whatsapp_status": result.status,
        "provider": result.provider,
        "detail": result.detail,
        "notification_id": notif.id,
    }


@router.post("/send-email")
def send_ai_response_to_email(
    payload: SendAIWhatsAppRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Send an AI Assistant summary/notification directly to the user's logged-in email."""
    from app.services.email_service import send_email_notification

    notif = create_notification(
        db,
        user_id=current_user.id,
        title="AI Medical Assistant Alert",
        message=payload.message.strip(),
        notification_type="ai_assistant",
        related_entity_type="ai_chat",
        send_whatsapp=False,
        send_email=False,
    )
    result = send_email_notification(
        current_user.email,
        "AI Medical Assistant Summary",
        payload.message.strip(),
    )
    notif.email_status = result.status
    notif.email_error = "" if result.status == "sent" else result.detail[:300]
    db.commit()
    db.refresh(notif)
    return {
        "email_status": result.status,
        "provider": result.provider,
        "detail": result.detail,
        "notification_id": notif.id,
    }


@router.get("/history", response_model=List[ChatHistoryItem])
def get_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == current_user.id)
        .order_by(ChatMessage.created_at.asc())
        .limit(100)
        .all()
    )
    result: List[ChatHistoryItem] = []
    for row in rows:
        try:
            raw_sources = json.loads(row.sources_json or "[]")
            sources = [SourceReference(**item) for item in raw_sources]
        except Exception:
            sources = []
        result.append(
            ChatHistoryItem(
                id=row.id,
                role=row.role,
                content=row.content,
                language=row.language,
                sources=sources,
                mode=row.mode,
                created_at=row.created_at,
            )
        )
    return result


@router.delete("/history")
def clear_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(ChatMessage).filter(ChatMessage.user_id == current_user.id).delete(
        synchronize_session=False
    )
    db.commit()
    return {"cleared": True}
