"""Chronological health timeline event management routes."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import HealthEvent, User
from app.schemas import HealthEventCreate, HealthEventOut, HealthEventUpdate

router = APIRouter(prefix="/api/timeline", tags=["Health Timeline"])


@router.post("", response_model=HealthEventOut, status_code=status.HTTP_201_CREATED)
def create_health_event(
    payload: HealthEventCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = HealthEvent(
        user_id=current_user.id,
        event_title=payload.event_title.strip(),
        description=payload.description.strip(),
        event_date=payload.event_date,
        event_type=payload.event_type.strip() or "General",
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


@router.get("", response_model=List[HealthEventOut])
def list_health_events(
    order: str = Query(default="desc", pattern="^(asc|desc)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(HealthEvent).filter(HealthEvent.user_id == current_user.id)
    if order == "asc":
        q = q.order_by(HealthEvent.event_date.asc(), HealthEvent.created_at.asc())
    else:
        q = q.order_by(HealthEvent.event_date.desc(), HealthEvent.created_at.desc())
    return q.all()


@router.put("/{event_id}", response_model=HealthEventOut)
def update_health_event(
    event_id: str,
    payload: HealthEventUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = (
        db.query(HealthEvent)
        .filter(HealthEvent.id == event_id, HealthEvent.user_id == current_user.id)
        .first()
    )
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Health event not found or access denied.",
        )

    if payload.event_title is not None:
        event.event_title = payload.event_title.strip()
    if payload.description is not None:
        event.description = payload.description.strip()
    if payload.event_date is not None:
        event.event_date = payload.event_date
    if payload.event_type is not None:
        event.event_type = payload.event_type.strip()

    db.commit()
    db.refresh(event)
    return event


@router.delete("/{event_id}")
def delete_health_event(
    event_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = (
        db.query(HealthEvent)
        .filter(HealthEvent.id == event_id, HealthEvent.user_id == current_user.id)
        .first()
    )
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Health event not found or access denied.",
        )
    db.delete(event)
    db.commit()
    return {"deleted": True, "event_id": event_id}
