"""Security utilities: Fernet encryption, file magic validation, path safety, and token verification."""

from __future__ import annotations

import base64
import hashlib
import hmac
import io
import json
import time
import uuid
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Tuple

import jwt
from cryptography.fernet import Fernet, InvalidToken
from PIL import Image
from pypdf import PdfReader
from supabase import Client, create_client

from app.config import settings


class SecurityValidationError(Exception):
    """Raised when file signature, token, or encryption validation fails."""


def _get_fernet() -> Fernet:
    return Fernet(settings.encryption_key.encode("utf-8"))


def encrypt_text(plaintext: str) -> str:
    """Encrypt extracted medical text using Fernet symmetric encryption."""
    if not plaintext:
        return ""
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_text(ciphertext: str) -> str:
    """Decrypt Fernet-encrypted medical text."""
    if not ciphertext:
        return ""
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise SecurityValidationError("Stored encrypted medical text could not be decrypted.") from exc


def encrypt_bytes(raw: bytes) -> str:
    """Encrypt raw uploaded file bytes with Fernet for persistent DB storage."""
    if not raw:
        return ""
    return _get_fernet().encrypt(raw).decode("utf-8")


def decrypt_bytes(ciphertext: str) -> bytes:
    """Decrypt Fernet-encrypted file bytes."""
    if not ciphertext:
        return b""
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8"))
    except InvalidToken as exc:
        raise SecurityValidationError("Stored encrypted document file could not be decrypted.") from exc


def validate_uploaded_file(content: bytes, filename: str, max_bytes: int) -> Tuple[str, str]:
    """Validate file size, magic-byte signature, and internal structure for PDF/PNG/JPEG."""
    if not content:
        raise SecurityValidationError("Uploaded file is empty.")
    if len(content) > max_bytes:
        raise SecurityValidationError(
            f"File exceeds the maximum allowed size of {settings.max_upload_mb} MB."
        )

    # Check actual file magic bytes rather than trusting extension or Content-Type
    if content.startswith(b"%PDF-"):
        try:
            reader = PdfReader(io.BytesIO(content))
            _ = len(reader.pages)
        except Exception as exc:
            raise SecurityValidationError("Corrupted or invalid PDF file.") from exc
        return "PDF", "application/pdf"

    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        try:
            with Image.open(io.BytesIO(content)) as img:
                img.verify()
        except Exception as exc:
            raise SecurityValidationError("Corrupted or invalid PNG image.") from exc
        return "PNG", "image/png"

    if content.startswith(b"\xff\xd8\xff"):
        try:
            with Image.open(io.BytesIO(content)) as img:
                img.verify()
        except Exception as exc:
            raise SecurityValidationError("Corrupted or invalid JPEG image.") from exc
        return "JPEG", "image/jpeg"

    raise SecurityValidationError(
        f"Unsupported or invalid file content for '{Path(filename).name}'. Only valid PDF, PNG, and JPEG files are permitted."
    )


def safe_storage_path(upload_dir: Path, user_id: str, file_type: str) -> Tuple[str, Path]:
    """Generate a server-side filename and ensure the resolved path stays within upload_dir."""
    ext_map = {"PDF": ".pdf", "PNG": ".png", "JPEG": ".jpg"}
    ext = ext_map.get(file_type, ".bin")
    safe_user_prefix = hashlib.sha256(user_id.encode("utf-8")).hexdigest()[:16]
    user_dir = (upload_dir / safe_user_prefix).resolve()
    upload_root = upload_dir.resolve()
    if upload_root not in user_dir.parents and user_dir != upload_root:
        raise SecurityValidationError("Invalid upload storage directory.")
    user_dir.mkdir(parents=True, exist_ok=True)

    stored_filename = f"{uuid.uuid4().hex}{ext}"
    target_path = (user_dir / stored_filename).resolve()
    if user_dir not in target_path.parents:
        raise SecurityValidationError("Path traversal attempt detected.")
    return stored_filename, target_path


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    """Verified identity extracted strictly from the validated access token."""

    user_id: str
    email: str
    full_name: str
    auth_provider: str


def _demo_hmac_secret() -> bytes:
    return hashlib.sha256(settings.encryption_key.encode("utf-8")).digest()


def create_demo_token(user_id: str, email: str, full_name: str, ttl_seconds: int = 86400) -> str:
    """Create a signed local demonstration token (only valid when DEMO_MODE=true)."""
    payload = {
        "sub": user_id,
        "email": email,
        "name": full_name,
        "exp": int(time.time()) + ttl_seconds,
        "mode": "demo",
    }
    encoded = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("utf-8")
    sig = hmac.new(_demo_hmac_secret(), encoded.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"demo.{encoded}.{sig}"


def _verify_demo_token(token: str) -> AuthenticatedPrincipal:
    if not settings.demo_mode:
        raise SecurityValidationError("Demonstration tokens are disabled when DEMO_MODE=false.")
    parts = token.split(".")
    if len(parts) != 3 or parts[0] != "demo":
        raise SecurityValidationError("Invalid demonstration token.")
    _, encoded, sig = parts
    expected_sig = hmac.new(_demo_hmac_secret(), encoded.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise SecurityValidationError("Invalid demonstration token signature.")
    try:
        payload = json.loads(base64.urlsafe_b64decode(encoded.encode("utf-8")).decode("utf-8"))
    except Exception as exc:
        raise SecurityValidationError("Malformed demonstration token.") from exc

    if int(payload.get("exp", 0)) < int(time.time()):
        raise SecurityValidationError("Demonstration session has expired. Please sign in again.")

    user_id = str(payload.get("sub", "")).strip()
    email = str(payload.get("email", "")).strip()
    full_name = str(payload.get("name", "Demo User")).strip() or "Demo User"
    if not user_id or not email:
        raise SecurityValidationError("Token is missing required identity claims.")
    return AuthenticatedPrincipal(
        user_id=user_id,
        email=email,
        full_name=full_name,
        auth_provider="demo",
    )


@lru_cache(maxsize=4)
def _cached_supabase_client(url: str, key: str) -> Client:
    return create_client(url, key)


def _get_supabase_client() -> Client:
    """Return a cached Supabase client using configured URL and API key."""
    key = settings.supabase_key or settings.supabase_service_role_key
    if not settings.supabase_url or not key:
        raise SecurityValidationError(
            "Supabase authentication is not configured. Set SUPABASE_URL and SUPABASE_KEY in backend/.env."
        )
    return _cached_supabase_client(settings.supabase_url, key)


def verify_access_token(token: str) -> AuthenticatedPrincipal:
    """Validate an incoming bearer token via Supabase Auth get_user(jwt) or signed local demo token."""
    token = token.strip()
    if not token:
        raise SecurityValidationError("Missing authentication token.")

    if token.startswith("demo."):
        return _verify_demo_token(token)

    if not settings.supabase_configured:
        raise SecurityValidationError(
            "Supabase authentication is not configured on the backend. Set SUPABASE_URL and SUPABASE_KEY in backend/.env."
        )

    # Primary verified-user check: Supabase Auth server-side JWT validation via supabase.auth.get_user(jwt)
    if settings.supabase_url and (settings.supabase_key or settings.supabase_service_role_key):
        try:
            sb_client = _get_supabase_client()
            user_response = sb_client.auth.get_user(token)
        except Exception as exc:
            raise SecurityValidationError("Invalid or expired Supabase session token.") from exc

        verified_user = getattr(user_response, "user", None)
        if verified_user is None:
            raise SecurityValidationError("Invalid or expired Supabase session token.")

        sub = str(getattr(verified_user, "id", "") or "").strip()
        email = str(getattr(verified_user, "email", "") or "").strip()
        meta = getattr(verified_user, "user_metadata", None) or {}
        if not isinstance(meta, dict):
            meta = {}
        full_name = str(
            meta.get("full_name") or meta.get("name") or (email.split("@")[0] if email else "User")
        ).strip()
        if not sub or not email:
            raise SecurityValidationError("Authenticated Supabase user claims are incomplete.")

        return AuthenticatedPrincipal(
            user_id=sub,
            email=email,
            full_name=full_name or "MediMemory User",
            auth_provider="supabase",
        )

    # Verified HS256 JWT validation using SUPABASE_JWT_SECRET (never decodes without signature check)
    if settings.supabase_jwt_secret:
        try:
            claims = jwt.decode(
                token,
                settings.supabase_jwt_secret,
                algorithms=["HS256"],
                audience="authenticated",
            )
            sub = str(claims.get("sub", "")).strip()
            email = str(claims.get("email", "")).strip()
            meta = claims.get("user_metadata") or {}
            full_name = str(meta.get("full_name") or meta.get("name") or email.split("@")[0]).strip()
            if not sub or not email:
                raise SecurityValidationError("Supabase token missing subject or email claim.")
            return AuthenticatedPrincipal(
                user_id=sub,
                email=email,
                full_name=full_name or "MediMemory User",
                auth_provider="supabase",
            )
        except jwt.ExpiredSignatureError as exc:
            raise SecurityValidationError("Authentication session has expired. Please log in again.") from exc
        except jwt.InvalidTokenError as exc:
            raise SecurityValidationError("Invalid Supabase authentication token.") from exc

    raise SecurityValidationError("Supabase authentication is not properly configured.")
