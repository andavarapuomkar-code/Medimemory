"""Medication reminder routes integrated with APScheduler."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import Medication, MedicationReminder, User
from app.schemas import ReminderCreate, ReminderOut, ReminderUpdate
from app.services.audit import record_audit_event
from app.services.scheduler import (
    execute_reminder_delivery,
    process_due_reminders,
    remove_reminder_job,
    schedule_or_update_reminder,
)

router = APIRouter(prefix="/api/reminders", tags=["Reminders"])


@router.post("", response_model=ReminderOut, status_code=status.HTTP_201_CREATED)
def create_reminder(
    payload: ReminderCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = (
        db.query(Medication)
        .filter(Medication.id == payload.medication_id, Medication.user_id == current_user.id)
        .first()
    )
    if med is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Medication not found or access denied.",
        )

    # Avoid duplicate identical reminder jobs for the same medication, time, and schedule
    existing = (
        db.query(MedicationReminder)
        .filter(
            MedicationReminder.user_id == current_user.id,
            MedicationReminder.medication_id == med.id,
            MedicationReminder.reminder_time == payload.reminder_time,
            MedicationReminder.schedule == payload.schedule,
        )
        .first()
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A reminder with this exact time and schedule already exists for this medication.",
        )

    reminder = MedicationReminder(
        medication_id=med.id,
        user_id=current_user.id,
        reminder_time=payload.reminder_time,
        schedule=payload.schedule,
        timezone_offset_minutes=payload.timezone_offset_minutes,
        enabled=payload.enabled and med.status == "Active",
        last_notification_status="Scheduled" if payload.enabled else "Disabled",
    )
    db.add(reminder)
    db.flush()

    schedule_or_update_reminder(reminder)
    # If scheduled for the current local minute, deliver immediately
    local_now = datetime.now(timezone.utc) + timedelta(minutes=payload.timezone_offset_minutes)
    if reminder.enabled and local_now.strftime("%H:%M") == reminder.reminder_time:
        execute_reminder_delivery(db, reminder, med)

    record_audit_event(
        db,
        user_id=current_user.id,
        action="REMINDER_CREATED",
        resource_type="reminder",
        resource_id=reminder.id,
        details_summary=f"Created {reminder.schedule} reminder at {reminder.reminder_time} for '{med.medication_name}'",
    )
    db.commit()
    db.refresh(reminder)

    return ReminderOut(
        id=reminder.id,
        medication_id=reminder.medication_id,
        medication_name=med.medication_name,
        reminder_time=reminder.reminder_time,
        schedule=reminder.schedule,
        timezone_offset_minutes=reminder.timezone_offset_minutes,
        enabled=reminder.enabled,
        last_notification_status=reminder.last_notification_status,
        last_triggered_at=reminder.last_triggered_at,
        created_at=reminder.created_at,
    )


@router.get("", response_model=List[ReminderOut])
def list_reminders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    process_due_reminders(db, user_id=current_user.id)
    rows = (
        db.query(MedicationReminder, Medication)
        .join(Medication, MedicationReminder.medication_id == Medication.id)
        .filter(MedicationReminder.user_id == current_user.id)
        .order_by(MedicationReminder.reminder_time.asc())
        .all()
    )
    return [
        ReminderOut(
            id=r.id,
            medication_id=r.medication_id,
            medication_name=m.medication_name,
            reminder_time=r.reminder_time,
            schedule=r.schedule,
            timezone_offset_minutes=r.timezone_offset_minutes,
            enabled=r.enabled,
            last_notification_status=r.last_notification_status,
            last_triggered_at=r.last_triggered_at,
            created_at=r.created_at,
        )
        for r, m in rows
    ]


@router.post("/process-due")
def process_user_due_reminders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Evaluate and dispatch any due medication reminders for the authenticated user."""
    triggered = process_due_reminders(db, user_id=current_user.id)
    return {"triggered": triggered}


@router.post("/{reminder_id}/trigger", response_model=ReminderOut)
def trigger_reminder_manually(
    reminder_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Immediately send a medication reminder alert to in-app notifications and email."""
    reminder = (
        db.query(MedicationReminder)
        .filter(MedicationReminder.id == reminder_id, MedicationReminder.user_id == current_user.id)
        .first()
    )
    if reminder is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reminder not found or access denied.",
        )
    med = db.query(Medication).filter(Medication.id == reminder.medication_id).first()
    if med is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found.")

    execute_reminder_delivery(db, reminder, med)
    db.commit()
    db.refresh(reminder)
    return ReminderOut(
        id=reminder.id,
        medication_id=reminder.medication_id,
        medication_name=med.medication_name,
        reminder_time=reminder.reminder_time,
        schedule=reminder.schedule,
        timezone_offset_minutes=reminder.timezone_offset_minutes,
        enabled=reminder.enabled,
        last_notification_status=reminder.last_notification_status,
        last_triggered_at=reminder.last_triggered_at,
        created_at=reminder.created_at,
    )


@router.put("/{reminder_id}", response_model=ReminderOut)
def update_reminder(
    reminder_id: str,
    payload: ReminderUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reminder = (
        db.query(MedicationReminder)
        .filter(MedicationReminder.id == reminder_id, MedicationReminder.user_id == current_user.id)
        .first()
    )
    if reminder is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reminder not found or access denied.",
        )

    med = db.query(Medication).filter(Medication.id == reminder.medication_id).first()
    if payload.reminder_time is not None:
        reminder.reminder_time = payload.reminder_time
    if payload.schedule is not None:
        reminder.schedule = payload.schedule
    if payload.timezone_offset_minutes is not None:
        reminder.timezone_offset_minutes = payload.timezone_offset_minutes
    if payload.enabled is not None:
        reminder.enabled = payload.enabled
        reminder.last_notification_status = "Scheduled" if payload.enabled else "Disabled"

    schedule_or_update_reminder(reminder)
    db.commit()
    db.refresh(reminder)

    return ReminderOut(
        id=reminder.id,
        medication_id=reminder.medication_id,
        medication_name=med.medication_name if med else "",
        reminder_time=reminder.reminder_time,
        schedule=reminder.schedule,
        timezone_offset_minutes=reminder.timezone_offset_minutes,
        enabled=reminder.enabled,
        last_notification_status=reminder.last_notification_status,
        last_triggered_at=reminder.last_triggered_at,
        created_at=reminder.created_at,
    )


@router.delete("/{reminder_id}")
def delete_reminder(
    reminder_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reminder = (
        db.query(MedicationReminder)
        .filter(MedicationReminder.id == reminder_id, MedicationReminder.user_id == current_user.id)
        .first()
    )
    if reminder is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reminder not found or access denied.",
        )

    remove_reminder_job(reminder.id)
    db.delete(reminder)
    db.commit()
    return {"deleted": True, "reminder_id": reminder_id}
