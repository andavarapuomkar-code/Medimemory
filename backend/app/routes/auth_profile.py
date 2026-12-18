"""Authentication, demo session helper, and user profile endpoints."""

from __future__ import annotations

import hashlib

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models import User
from app.schemas import UserProfileOut, UserProfileUpdate
from app.security import create_demo_token
from app.services.audit import record_audit_event
from app.services.whatsapp import normalize_whatsapp_number

router = APIRouter(prefix="/api", tags=["Profile & Auth"])


class DemoLoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    full_name: str = Field(default="Aarav Sharma (Demo)", min_length=1, max_length=200)


class DemoLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    auth_mode: str = "demo"
    user: UserProfileOut


@router.post("/auth/demo-session", response_model=DemoLoginResponse)
def create_demo_session(payload: DemoLoginRequest, db: Session = Depends(get_db)):
    """Issue a signed local demonstration token ONLY when DEMO_MODE=true."""
    if not settings.demo_mode:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demonstration login is disabled. Sign in with Supabase authentication.",
        )

    normalized_email = payload.email.strip().lower()
    user_id = f"demo_{hashlib.sha256(normalized_email.encode('utf-8')).hexdigest()[:20]}"
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        user = User(
            id=user_id,
            email=normalized_email,
            full_name=payload.full_name.strip(),
            auth_provider="demo",
        )
        db.add(user)
        db.flush()

    record_audit_event(
        db,
        user_id=user.id,
        action="DEMO_LOGIN",
        resource_type="session",
        resource_id=user.id,
        details_summary="Authenticated in Local Demonstration Mode",
    )
    db.commit()
    db.refresh(user)

    token = create_demo_token(user.id, user.email, user.full_name)
    return DemoLoginResponse(access_token=token, user=UserProfileOut.model_validate(user))


@router.get("/profile", response_model=UserProfileOut)
def get_profile(current_user: User = Depends(get_current_user)):
    return current_user


@router.put("/profile", response_model=UserProfileOut)
def update_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.full_name = payload.full_name.strip()
    current_user.phone = payload.phone.strip()
    current_user.preferred_language = payload.preferred_language

    if payload.whatsapp_number is not None:
        raw_wa = payload.whatsapp_number.strip()
        if raw_wa:
            normalized = normalize_whatsapp_number(raw_wa)
            if not normalized:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid WhatsApp number. Include your country code, e.g. +919876543210.",
                )
            current_user.whatsapp_number = normalized
        else:
            current_user.whatsapp_number = ""

    if payload.whatsapp_notifications_enabled is not None:
        if payload.whatsapp_notifications_enabled and not current_user.whatsapp_number:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Enter a valid WhatsApp number (with country code) before enabling WhatsApp notifications.",
            )
        current_user.whatsapp_notifications_enabled = payload.whatsapp_notifications_enabled

    if payload.email_notifications_enabled is not None:
        current_user.email_notifications_enabled = payload.email_notifications_enabled

    record_audit_event(
        db,
        user_id=current_user.id,
        action="PROFILE_UPDATED",
        resource_type="user",
        resource_id=current_user.id,
        details_summary="Updated profile settings",
    )
    db.commit()
    db.refresh(current_user)
    return current_user
