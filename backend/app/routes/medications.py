"""Medication management CRUD routes (no automated dosage recommendations)."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import Medication, MedicationLog, MedicationReminder, User
from app.schemas import MedicationCreate, MedicationOut, MedicationUpdate, ReminderOut
from app.services.audit import create_notification, record_audit_event
from app.services.scheduler import remove_reminder_job, schedule_or_update_reminder

router = APIRouter(prefix="/api/medications", tags=["Medications"])


def _get_owned_medication(db: Session, medication_id: str, user_id: str) -> Medication:
    med = (
        db.query(Medication)
        .filter(Medication.id == medication_id, Medication.user_id == user_id)
        .first()
    )
    if med is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Medication not found or access denied.",
        )
    return med


def _serialize_medication(med: Medication) -> MedicationOut:
    reminders = [
        ReminderOut(
            id=r.id,
            medication_id=r.medication_id,
            medication_name=med.medication_name,
            reminder_time=r.reminder_time,
            schedule=r.schedule,
            enabled=r.enabled,
            last_notification_status=r.last_notification_status,
            last_triggered_at=r.last_triggered_at,
            created_at=r.created_at,
        )
        for r in med.reminders
    ]
    return MedicationOut(
        id=med.id,
        medication_name=med.medication_name,
        dosage=med.dosage,
        frequency=med.frequency,
        status=med.status,
        notes=med.notes,
        created_at=med.created_at,
        updated_at=med.updated_at,
        reminders=reminders,
    )


@router.post("", response_model=MedicationOut, status_code=status.HTTP_201_CREATED)
def create_medication(
    payload: MedicationCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = Medication(
        user_id=current_user.id,
        medication_name=payload.medication_name.strip(),
        dosage=payload.dosage.strip(),
        frequency=payload.frequency.strip(),
        notes=payload.notes.strip(),
        status="Active",
    )
    db.add(med)
    db.flush()

    db.add(
        MedicationLog(
            medication_id=med.id,
            user_id=current_user.id,
            action="CREATED",
            notes=f"Recorded {med.medication_name} ({med.dosage}, {med.frequency})",
        )
    )
    record_audit_event(
        db,
        user_id=current_user.id,
        action="MEDICATION_CREATED",
        resource_type="medication",
        resource_id=med.id,
        details_summary=f"Added medication '{med.medication_name}'",
    )
    db.commit()
    db.refresh(med)
    return _serialize_medication(med)


@router.get("", response_model=List[MedicationOut])
def list_medications(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    meds = (
        db.query(Medication)
        .filter(Medication.user_id == current_user.id)
        .order_by(Medication.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return [_serialize_medication(m) for m in meds]


@router.get("/{medication_id}", response_model=MedicationOut)
def get_medication(
    medication_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = _get_owned_medication(db, medication_id, current_user.id)
    return _serialize_medication(med)


@router.put("/{medication_id}", response_model=MedicationOut)
def update_medication(
    medication_id: str,
    payload: MedicationUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = _get_owned_medication(db, medication_id, current_user.id)
    previous_status = med.status

    if payload.medication_name is not None:
        med.medication_name = payload.medication_name.strip()
    if payload.dosage is not None:
        med.dosage = payload.dosage.strip()
    if payload.frequency is not None:
        med.frequency = payload.frequency.strip()
    if payload.notes is not None:
        med.notes = payload.notes.strip()
    if payload.status is not None:
        med.status = payload.status

    action = "UPDATED"
    if payload.status == "Discontinued" and previous_status != "Discontinued":
        action = "DISCONTINUED"
        for rem in med.reminders:
            rem.enabled = False
            rem.last_notification_status = "Paused (Medication Discontinued)"
            remove_reminder_job(rem.id)
        create_notification(
            db,
            user_id=current_user.id,
            title="Medication Discontinued",
            message=f"{med.medication_name} was marked as discontinued and its reminders were paused.",
            notification_type="medication_status",
            related_entity_type="medication",
            related_entity_id=med.id,
        )
    elif payload.status == "Active" and previous_status == "Discontinued":
        action = "REACTIVATED"
        for rem in med.reminders:
            if rem.enabled:
                schedule_or_update_reminder(rem)

    db.add(
        MedicationLog(
            medication_id=med.id,
            user_id=current_user.id,
            action=action,
            notes=f"Medication status: {med.status}",
        )
    )
    record_audit_event(
        db,
        user_id=current_user.id,
        action=f"MEDICATION_{action}",
        resource_type="medication",
        resource_id=med.id,
        details_summary=f"Medication '{med.medication_name}' {action.lower()}",
    )
    db.commit()
    db.refresh(med)
    return _serialize_medication(med)


@router.delete("/{medication_id}")
def delete_medication(
    medication_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = _get_owned_medication(db, medication_id, current_user.id)
    for rem in med.reminders:
        remove_reminder_job(rem.id)
    name = med.medication_name
    db.delete(med)
    record_audit_event(
        db,
        user_id=current_user.id,
        action="MEDICATION_DELETED",
        resource_type="medication",
        resource_id=medication_id,
        details_summary=f"Deleted medication '{name}'",
    )
    db.commit()
    return {"deleted": True, "medication_id": medication_id}
