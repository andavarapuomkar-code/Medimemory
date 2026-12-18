"""Owner-scoped family health profile management routes."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import FamilyProfile, User
from app.schemas import FamilyProfileCreate, FamilyProfileOut, FamilyProfileUpdate
from app.services.audit import record_audit_event

router = APIRouter(prefix="/api/family", tags=["Family Profiles"])


def _to_out(item: FamilyProfile) -> FamilyProfileOut:
    return FamilyProfileOut(
        id=item.id,
        name=item.name,
        relationship=item.relationship_type,
        date_of_birth=item.date_of_birth,
        notes=item.notes,
        created_at=item.created_at,
    )


@router.post("", response_model=FamilyProfileOut, status_code=status.HTTP_201_CREATED)
def create_family_profile(
    payload: FamilyProfileCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = FamilyProfile(
        user_id=current_user.id,
        name=payload.name.strip(),
        relationship_type=payload.relationship.strip(),
        date_of_birth=payload.date_of_birth.strip(),
        notes=payload.notes.strip(),
    )
    db.add(profile)
    db.flush()
    record_audit_event(
        db,
        user_id=current_user.id,
        action="FAMILY_PROFILE_CREATED",
        resource_type="family_profile",
        resource_id=profile.id,
        details_summary=f"Added family profile ({profile.relationship_type})",
    )
    db.commit()
    db.refresh(profile)
    return _to_out(profile)


@router.get("", response_model=List[FamilyProfileOut])
def list_family_profiles(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = (
        db.query(FamilyProfile)
        .filter(FamilyProfile.user_id == current_user.id)
        .order_by(FamilyProfile.created_at.desc())
        .all()
    )
    return [_to_out(i) for i in items]


@router.put("/{family_id}", response_model=FamilyProfileOut)
def update_family_profile(
    family_id: str,
    payload: FamilyProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = (
        db.query(FamilyProfile)
        .filter(FamilyProfile.id == family_id, FamilyProfile.user_id == current_user.id)
        .first()
    )
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Family profile not found or access denied.",
        )

    if payload.name is not None:
        item.name = payload.name.strip()
    if payload.relationship is not None:
        item.relationship_type = payload.relationship.strip()
    if payload.date_of_birth is not None:
        item.date_of_birth = payload.date_of_birth.strip()
    if payload.notes is not None:
        item.notes = payload.notes.strip()

    db.commit()
    db.refresh(item)
    return _to_out(item)


@router.delete("/{family_id}")
def delete_family_profile(
    family_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = (
        db.query(FamilyProfile)
        .filter(FamilyProfile.id == family_id, FamilyProfile.user_id == current_user.id)
        .first()
    )
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Family profile not found or access denied.",
        )
    db.delete(item)
    db.commit()
    return {"deleted": True, "family_id": family_id}
