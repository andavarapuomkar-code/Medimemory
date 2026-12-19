"""In-application notification center routes."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import Notification, User
from app.schemas import NotificationOut
from app.services.audit import create_notification
from app.services.email_service import send_email_notification
from app.services.scheduler import process_due_reminders
from app.services.whatsapp import send_whatsapp_message

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


@router.get("", response_model=List[NotificationOut])
def list_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    process_due_reminders(db, user_id=current_user.id)
    return (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(100)
        .all()
    )


@router.put("/read-all")
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(Notification).filter(
        Notification.user_id == current_user.id, Notification.is_read.is_(False)
    ).update({"is_read": True}, synchronize_session=False)
    db.commit()
    return {"marked_all_read": True}


@router.put("/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == current_user.id)
        .first()
    )
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found or access denied.",
        )
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif


@router.delete("/{notification_id}")
def delete_notification(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == current_user.id)
        .first()
    )
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found or access denied.",
        )
    db.delete(notif)
    db.commit()
    return {"deleted": True, "notification_id": notification_id}


@router.post("/test-whatsapp")
def test_whatsapp_notification(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a test notification and attempt delivery to the user's configured WhatsApp number."""
    if not current_user.whatsapp_number:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please save a WhatsApp number (with country code, e.g. +919876543210) first.",
        )

    notif = create_notification(
        db,
        user_id=current_user.id,
        title="WhatsApp Test Notification",
        message=f"Hello {current_user.full_name}, this is a test alert from MediMemory.",
        notification_type="whatsapp_test",
        send_whatsapp=False,
    )
    result = send_whatsapp_message(
        current_user.whatsapp_number,
        f"MediMemory Test Alert: Hello {current_user.full_name}, your WhatsApp notifications are connected.",
    )
    notif.whatsapp_status = result.status
    notif.whatsapp_error = "" if result.status == "sent" else result.detail[:300]
    db.commit()
    db.refresh(notif)
    return {
        "whatsapp_status": result.status,
        "provider": result.provider,
        "detail": result.detail,
        "notification": NotificationOut.model_validate(notif),
    }


@router.post("/test-email")
def test_email_notification(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a test notification and send it to the user's logged-in email address."""
    notif = create_notification(
        db,
        user_id=current_user.id,
        title="Email Notification Test",
        message=f"Hello {current_user.full_name}, your MediMemory email alerts are connected to {current_user.email}.",
        notification_type="email_test",
        send_whatsapp=False,
        send_email=False,
    )
    result = send_email_notification(
        current_user.email,
        "MediMemory Email Test Alert",
        f"Hello {current_user.full_name}, this is a test alert confirming MediMemory notifications deliver to {current_user.email}.",
    )
    notif.email_status = result.status
    notif.email_error = "" if result.status == "sent" else result.detail[:300]
    db.commit()
    db.refresh(notif)
    return {
        "email_status": result.status,
        "provider": result.provider,
        "detail": result.detail,
        "notification": NotificationOut.model_validate(notif),
    }


@router.post("/{notification_id}/resend-email")
def resend_notification_email(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retry delivering an existing notification to the user's logged-in email."""
    notif = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == current_user.id)
        .first()
    )
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found or access denied.",
        )

    result = send_email_notification(current_user.email, notif.title, notif.message)
    notif.email_status = result.status
    notif.email_error = "" if result.status == "sent" else result.detail[:300]
    db.commit()
    db.refresh(notif)
    return {
        "email_status": result.status,
        "provider": result.provider,
        "detail": result.detail,
        "notification": NotificationOut.model_validate(notif),
    }


@router.post("/{notification_id}/resend-whatsapp")
def resend_notification_whatsapp(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retry delivering an existing notification to the user's WhatsApp number."""
    notif = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == current_user.id)
        .first()
    )
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found or access denied.",
        )
    if not current_user.whatsapp_number:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Save your WhatsApp number first.",
        )

    result = send_whatsapp_message(
        current_user.whatsapp_number,
        f"MediMemory Alert — {notif.title}\n{notif.message}",
    )
    notif.whatsapp_status = result.status
    notif.whatsapp_error = "" if result.status == "sent" else result.detail[:300]
    db.commit()
    db.refresh(notif)
    return {
        "whatsapp_status": result.status,
        "provider": result.provider,
        "detail": result.detail,
        "notification": NotificationOut.model_validate(notif),
    }


@router.post("/test-email")
def test_email_notification(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a test notification and send it to the user's logged-in email address."""
    notif = create_notification(
        db,
        user_id=current_user.id,
        title="Email Notification Test",
        message=f"Hello {current_user.full_name}, your MediMemory email alerts are connected to {current_user.email}.",
        notification_type="email_test",
        send_whatsapp=False,
        send_email=False,
    )
    result = send_email_notification(
        current_user.email,
        "MediMemory Email Test Alert",
        f"Hello {current_user.full_name}, this is a test alert confirming MediMemory notifications deliver to {current_user.email}.",
    )
    notif.email_status = result.status
    notif.email_error = "" if result.status == "sent" else result.detail[:300]
    db.commit()
    db.refresh(notif)
    return {
        "email_status": result.status,
        "provider": result.provider,
        "detail": result.detail,
        "notification": NotificationOut.model_validate(notif),
    }


@router.post("/{notification_id}/resend-email")
def resend_notification_email(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retry delivering an existing notification to the user's logged-in email."""
    notif = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == current_user.id)
        .first()
    )
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found or access denied.",
        )

    result = send_email_notification(current_user.email, notif.title, notif.message)
    notif.email_status = result.status
    notif.email_error = "" if result.status == "sent" else result.detail[:300]
    db.commit()
    db.refresh(notif)
    return {
        "email_status": result.status,
        "provider": result.provider,
        "detail": result.detail,
        "notification": NotificationOut.model_validate(notif),
    }
