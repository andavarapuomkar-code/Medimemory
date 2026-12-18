"""Voice Assistant API routes powered by ElevenLabs STT/TTS and verified RAG."""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models import User, VoiceAsset
from app.schemas import VoiceAskResponse, VoiceSpeechRequest, VoiceTranscribeResponse
from app.services.ai_assistant import MedicalAIAssistant
from app.services.audit import record_audit_event
from app.services.voice import (
    VoiceServiceError,
    synthesize_speech_elevenlabs,
    transcribe_audio_elevenlabs,
)

router = APIRouter(prefix="/api/voice", tags=["Voice Assistant"])
_assistant = MedicalAIAssistant()


@router.post("/transcribe", response_model=VoiceTranscribeResponse)
async def transcribe_voice(
    audio: UploadFile = File(...),
    language: str = Form("en"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    audio_bytes = await audio.read()
    try:
        transcript, mode = transcribe_audio_elevenlabs(
            audio_bytes, audio.filename or "recording.webm", audio.content_type or "audio/webm"
        )
    except VoiceServiceError as exc:
        code = (
            status.HTTP_503_SERVICE_UNAVAILABLE
            if "not configured" in str(exc).lower()
            else status.HTTP_400_BAD_REQUEST
        )
        raise HTTPException(status_code=code, detail=str(exc)) from exc

    db.add(
        VoiceAsset(
            user_id=current_user.id,
            direction="input",
            mime_type=audio.content_type or "audio/webm",
            provider=mode,
            status="transcribed",
        )
    )
    db.commit()
    return VoiceTranscribeResponse(transcript=transcript, mode=mode, language=language)


@router.post("/speech")
def text_to_speech(
    payload: VoiceSpeechRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        audio_b64, mime_type, mode = synthesize_speech_elevenlabs(payload.text)
    except VoiceServiceError as exc:
        code = (
            status.HTTP_503_SERVICE_UNAVAILABLE
            if "not configured" in str(exc).lower()
            else status.HTTP_400_BAD_REQUEST
        )
        raise HTTPException(status_code=code, detail=str(exc)) from exc

    db.add(
        VoiceAsset(
            user_id=current_user.id,
            direction="output",
            mime_type=mime_type,
            provider=mode,
            status="synthesized",
        )
    )
    db.commit()
    return {"audio_base64": audio_b64, "audio_mime_type": mime_type, "mode": mode}


@router.post("/ask", response_model=VoiceAskResponse)
async def voice_ask_pipeline(
    audio: UploadFile | None = File(default=None),
    transcript_override: str = Form(default=""),
    language: str = Form(default="en"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """End-to-end voice assistant: ElevenLabs STT -> Verified RAG + OpenAI -> ElevenLabs TTS."""
    transcript = transcript_override.strip()
    if audio is not None:
        audio_bytes = await audio.read()
        if not settings.elevenlabs_configured and transcript:
            # Explicit fallback only when client supplies browser SpeechRecognition transcript in demo mode
            if not settings.demo_mode:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="ElevenLabs STT is not configured and DEMO_MODE is disabled.",
                )
        else:
            try:
                transcript, _ = transcribe_audio_elevenlabs(
                    audio_bytes,
                    audio.filename or "recording.webm",
                    audio.content_type or "audio/webm",
                )
            except VoiceServiceError as exc:
                code = (
                    status.HTTP_503_SERVICE_UNAVAILABLE
                    if "not configured" in str(exc).lower()
                    else status.HTTP_400_BAD_REQUEST
                )
                raise HTTPException(status_code=code, detail=str(exc)) from exc

    if not transcript:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No audio recording or transcript was provided.",
        )

    ai_resp = _assistant.answer_question(
        db=db,
        user_id=current_user.id,
        question=transcript,
        requested_language=language,
    )

    audio_b64 = None
    audio_mime = None
    tts_status = "unavailable"
    if settings.elevenlabs_configured:
        try:
            audio_b64, audio_mime, _ = synthesize_speech_elevenlabs(ai_resp.answer)
            tts_status = "elevenlabs"
        except VoiceServiceError:
            tts_status = "tts_error"
    elif settings.demo_mode:
        tts_status = "browser_speech_demo"

    record_audit_event(
        db,
        user_id=current_user.id,
        action="VOICE_ASSISTANT_QUERY",
        resource_type="voice_assistant",
        details_summary=f"Voice query processed ({ai_resp.mode}, tts={tts_status})",
    )
    db.commit()

    return VoiceAskResponse(
        transcript=transcript,
        answer=ai_resp.answer,
        language=ai_resp.language,
        mode=ai_resp.mode,
        audio_base64=audio_b64,
        audio_mime_type=audio_mime,
        tts_status=tts_status,
        sources=ai_resp.sources,
        disclaimer=ai_resp.disclaimer,
    )
