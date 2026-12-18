"""User-scoped audit log retrieval route."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import AuditRecord, User
from app.schemas import AuditRecordOut

router = APIRouter(prefix="/api/audit", tags=["Audit"])


@router.get("", response_model=List[AuditRecordOut])
def list_audit_records(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(AuditRecord)
        .filter(AuditRecord.user_id == current_user.id)
        .order_by(AuditRecord.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
