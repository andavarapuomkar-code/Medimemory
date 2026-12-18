"""FastAPI authentication and ownership dependencies."""

from __future__ import annotations

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.security import SecurityValidationError, verify_access_token

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Validate bearer token, derive user identity from token claims, and return User."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Bearer token.",
        )

    try:
        principal = verify_access_token(credentials.credentials)
    except SecurityValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    user = db.query(User).filter(User.id == principal.user_id).first()
    if user is None:
        # Prevent a prior demo-mode user with the same email from blocking real Supabase onboarding
        conflicting = db.query(User).filter(User.email == principal.email).first()
        if conflicting is not None and conflicting.auth_provider == "demo" and principal.auth_provider == "supabase":
            conflicting.email = f"archived_{conflicting.id}@demo.medimemory.local"
            db.flush()

        user = User(
            id=principal.user_id,
            email=principal.email,
            full_name=principal.full_name,
            auth_provider=principal.auth_provider,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    return user
