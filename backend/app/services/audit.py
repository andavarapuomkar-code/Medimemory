"""Audit logging, in-app notification, email, and optional WhatsApp delivery helpers."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import AuditRecord, Notification, User
from app.services.email_service import send_email_notification
from app.services.whatsapp import send_whatsapp_message


def record_audit_event(
    db: Session,
    *,
    user_id: str,
    action: str,
    resource_type: str,
    resource_id: str = "",
    status: str = "success",
    details_summary: str = "",
) -> AuditRecord:
    """Persist an audit log entry without storing sensitive medical content or secrets."""
    entry = AuditRecord(
        user_id=user_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        status=status,
        details_summary=details_summary[:300],
    )
    db.add(entry)
    return entry


def create_notification(
    db: Session,
    *,
    user_id: str,
    title: str,
    message: str,
    notification_type: str = "system",
    related_entity_type: str = "",
    related_entity_id: str = "",
    send_whatsapp: bool = True,
    send_email: bool = True,
) -> Notification:
    """Create a user-scoped in-app notification and dispatch to logged-in email (and WhatsApp if enabled)."""
    whatsapp_status = "disabled"
    whatsapp_error = ""
    email_status = "disabled"
    email_error = ""

    user = db.query(User).filter(User.id == user_id).first()
    if user is not None:
        if send_email and user.email_notifications_enabled and user.email:
            email_res = send_email_notification(user.email, title, message)
            email_status = email_res.status
            email_error = "" if email_res.status == "sent" else email_res.detail[:300]

        if send_whatsapp and user.whatsapp_notifications_enabled and user.whatsapp_number:
            wa_res = send_whatsapp_message(
                user.whatsapp_number,
                f"MediMemory Alert — {title}\n{message}",
            )
            whatsapp_status = wa_res.status
            whatsapp_error = "" if wa_res.status == "sent" else wa_res.detail[:300]

    notif = Notification(
        user_id=user_id,
        title=title[:200],
        message=message,
        notification_type=notification_type,
        related_entity_type=related_entity_type,
        related_entity_id=related_entity_id,
        whatsapp_status=whatsapp_status,
        whatsapp_error=whatsapp_error,
        email_status=email_status,
        email_error=email_error,
    )
    db.add(notif)
    return notif
