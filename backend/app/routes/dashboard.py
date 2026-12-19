"""Dashboard aggregation endpoint scoped strictly to the authenticated user."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import (
    Appointment,
    Document,
    FamilyProfile,
    HealthEvent,
    Medication,
    Notification,
    User,
)
from app.schemas import DashboardOut, DashboardStats, UserProfileOut
from app.services.scheduler import process_due_reminders

router = APIRouter(prefix="/api", tags=["Dashboard"])


@router.get("/dashboard", response_model=DashboardOut)
def get_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    process_due_reminders(db, user_id=current_user.id)
    total_documents = db.query(Document).filter(Document.user_id == current_user.id).count()
    verified_documents = (
        db.query(Document)
        .filter(Document.user_id == current_user.id, Document.verification_status == "Verified")
        .count()
    )
    active_medications = (
        db.query(Medication)
        .filter(Medication.user_id == current_user.id, Medication.status == "Active")
        .count()
    )
    upcoming_appointments_count = (
        db.query(Appointment)
        .filter(Appointment.user_id == current_user.id, Appointment.status == "Upcoming")
        .count()
    )
    family_profiles_count = (
        db.query(FamilyProfile).filter(FamilyProfile.user_id == current_user.id).count()
    )
    unread_notifications = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id, Notification.is_read.is_(False))
        .count()
    )

    recent_documents = (
        db.query(Document)
        .filter(Document.user_id == current_user.id)
        .order_by(Document.upload_timestamp.desc())
        .limit(5)
        .all()
    )
    upcoming_appointments = (
        db.query(Appointment)
        .filter(Appointment.user_id == current_user.id, Appointment.status == "Upcoming")
        .order_by(Appointment.appointment_date.asc(), Appointment.appointment_time.asc())
        .limit(5)
        .all()
    )
    medications_overview = (
        db.query(Medication)
        .filter(Medication.user_id == current_user.id)
        .order_by(Medication.created_at.desc())
        .limit(5)
        .all()
    )
    recent_timeline = (
        db.query(HealthEvent)
        .filter(HealthEvent.user_id == current_user.id)
        .order_by(HealthEvent.event_date.desc(), HealthEvent.created_at.desc())
        .limit(5)
        .all()
    )

    return DashboardOut(
        user=UserProfileOut.model_validate(current_user),
        stats=DashboardStats(
            total_documents=total_documents,
            verified_documents=verified_documents,
            active_medications=active_medications,
            upcoming_appointments=upcoming_appointments_count,
            family_profiles=family_profiles_count,
            unread_notifications=unread_notifications,
        ),
        recent_documents=recent_documents,
        upcoming_appointments=upcoming_appointments,
        medications_overview=medications_overview,
        recent_timeline=recent_timeline,
    )
