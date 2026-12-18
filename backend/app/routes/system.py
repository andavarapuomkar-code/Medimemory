"""System health and non-sensitive capability diagnostics."""

from __future__ import annotations

from fastapi import APIRouter

from app.config import settings
from app.services.document_processor import is_tesseract_available, is_windows_ocr_available
from app.services.email_service import get_email_provider
from app.services.neo4j_service import get_neo4j_status
from app.services.whatsapp import get_whatsapp_provider

router = APIRouter(tags=["System"])


@router.get("/health")
def health_check():
    """Return service health and feature readiness flags (never exposes secrets)."""
    return {
        "status": "ok",
        "app": settings.app_name,
        "demo_mode": settings.demo_mode,
        "capabilities": {
            "supabase_auth": settings.supabase_configured,
            "openai_rag": settings.openai_configured,
            "elevenlabs_voice": settings.elevenlabs_configured,
            "tesseract_ocr": is_tesseract_available(),
            "windows_ocr": is_windows_ocr_available(),
            "fernet_encryption": True,
            "neo4j_graph": get_neo4j_status()["configured"],
            "email_notifications": settings.email_configured,
            "email_provider": get_email_provider(),
            "whatsapp_notifications": settings.whatsapp_configured,
            "whatsapp_provider": get_whatsapp_provider(),
            "database_backend": settings.database_backend,
            "database_persistent": settings.database_persistent,
        },
    }
