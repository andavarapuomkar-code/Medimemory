"""Doctor appointment management CRUD routes."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import Appointment, User
from app.schemas import AppointmentCreate, AppointmentOut, AppointmentUpdate
from app.services.audit import create_notification, record_audit_event

router = APIRouter(prefix="/api/appointments", tags=["Appointments"])


def _get_owned_appointment(db: Session, appointment_id: str, user_id: str) -> Appointment:
    appt = (
        db.query(Appointment)
        .filter(Appointment.id == appointment_id, Appointment.user_id == user_id)
        .first()
    )
    if appt is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Appointment not found or access denied.",
        )
    return appt


@router.post("", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
def create_appointment(
    payload: AppointmentCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = Appointment(
        user_id=current_user.id,
        doctor_name=payload.doctor_name.strip(),
        appointment_date=payload.appointment_date,
        appointment_time=payload.appointment_time,
        reason=payload.reason.strip(),
        location=payload.location.strip(),
        notes=payload.notes.strip(),
        status="Upcoming",
    )
    db.add(appt)
    db.flush()

    create_notification(
        db,
        user_id=current_user.id,
        title="Appointment Scheduled",
        message=f"Visit with {appt.doctor_name} on {appt.appointment_date} at {appt.appointment_time}.",
        notification_type="appointment",
        related_entity_type="appointment",
        related_entity_id=appt.id,
    )
    record_audit_event(
        db,
        user_id=current_user.id,
        action="APPOINTMENT_CREATED",
        resource_type="appointment",
        resource_id=appt.id,
        details_summary=f"Scheduled appointment with {appt.doctor_name} on {appt.appointment_date}",
    )
    db.commit()
    db.refresh(appt)
    return appt


@router.get("", response_model=List[AppointmentOut])
def list_appointments(
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Appointment)
        .filter(Appointment.user_id == current_user.id)
        .order_by(Appointment.appointment_date.asc(), Appointment.appointment_time.asc())
        .offset(offset)
        .limit(limit)
        .all()
    )


@router.put("/{appointment_id}", response_model=AppointmentOut)
def update_appointment(
    appointment_id: str,
    payload: AppointmentUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = _get_owned_appointment(db, appointment_id, current_user.id)
    if payload.doctor_name is not None:
        appt.doctor_name = payload.doctor_name.strip()
    if payload.appointment_date is not None:
        appt.appointment_date = payload.appointment_date
    if payload.appointment_time is not None:
        appt.appointment_time = payload.appointment_time
    if payload.reason is not None:
        appt.reason = payload.reason.strip()
    if payload.status is not None:
        appt.status = payload.status
    if payload.location is not None:
        appt.location = payload.location.strip()
    if payload.notes is not None:
        appt.notes = payload.notes.strip()

    db.commit()
    db.refresh(appt)
    return appt


@router.delete("/{appointment_id}")
def delete_appointment(
    appointment_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = _get_owned_appointment(db, appointment_id, current_user.id)
    db.delete(appt)
    db.commit()
    return {"deleted": True, "appointment_id": appointment_id}
