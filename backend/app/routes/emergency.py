"""Owner-only Emergency Medical Card routes (no public unauthenticated access)."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import EmergencyCard, User
from app.schemas import EmergencyCardOut, EmergencyCardUpsert
from app.services.audit import record_audit_event

router = APIRouter(prefix="/api/emergency-card", tags=["Emergency Card"])


@router.get("", response_model=Optional[EmergencyCardOut])
def get_emergency_card(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = db.query(EmergencyCard).filter(EmergencyCard.user_id == current_user.id).first()
    return card


@router.put("", response_model=EmergencyCardOut)
def upsert_emergency_card(
    payload: EmergencyCardUpsert,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = db.query(EmergencyCard).filter(EmergencyCard.user_id == current_user.id).first()
    if card is None:
        card = EmergencyCard(
            user_id=current_user.id,
            full_name=payload.full_name.strip(),
            blood_group=payload.blood_group,
            allergies=payload.allergies.strip(),
            existing_conditions=payload.existing_conditions.strip(),
            emergency_contact_name=payload.emergency_contact_name.strip(),
            emergency_contact_phone=payload.emergency_contact_phone.strip(),
            emergency_contact_relationship=payload.emergency_contact_relationship.strip(),
        )
        db.add(card)
    else:
        card.full_name = payload.full_name.strip()
        card.blood_group = payload.blood_group
        card.allergies = payload.allergies.strip()
        card.existing_conditions = payload.existing_conditions.strip()
        card.emergency_contact_name = payload.emergency_contact_name.strip()
        card.emergency_contact_phone = payload.emergency_contact_phone.strip()
        card.emergency_contact_relationship = payload.emergency_contact_relationship.strip()

    record_audit_event(
        db,
        user_id=current_user.id,
        action="EMERGENCY_CARD_UPDATED",
        resource_type="emergency_card",
        details_summary="Updated emergency medical card details",
    )
    db.commit()
    db.refresh(card)
    return card
