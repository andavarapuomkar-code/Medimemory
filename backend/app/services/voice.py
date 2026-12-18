"""ElevenLabs Speech-to-Text and Text-to-Speech integration service."""

from __future__ import annotations

import base64
import logging
from typing import Tuple

import httpx

from app.config import settings

logger = logging.getLogger("medimemory.voice")

ALLOWED_AUDIO_MIME_TYPES = {
    "audio/webm",
    "audio/wav",
    "audio/x-wav",
    "audio/mpeg",
    "audio/mp3",
    "audio/mp4",
    "audio/ogg",
    "audio/flac",
}


class VoiceServiceError(Exception):
    """Raised when voice audio validation, configuration, or ElevenLabs API fails."""


def transcribe_audio_elevenlabs(audio_bytes: bytes, filename: str, mime_type: str) -> Tuple[str, str]:
    """Send audio to ElevenLabs Speech-to-Text and return (transcript, mode)."""
    if not audio_bytes or len(audio_bytes) < 128:
        raise VoiceServiceError("Audio recording is empty or too short.")

    clean_mime = (mime_type or "audio/webm").split(";")[0].strip().lower()
    if clean_mime not in ALLOWED_AUDIO_MIME_TYPES and not clean_mime.startswith("audio/"):
        raise VoiceServiceError(f"Unsupported audio format: {clean_mime}")

    if not settings.elevenlabs_configured:
        raise VoiceServiceError(
            "ElevenLabs API credentials (ELEVENLABS_API_KEY) are not configured on the backend."
        )

    url = "https://api.elevenlabs.io/v1/speech-to-text"
    try:
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(
                url,
                headers={"xi-api-key": settings.elevenlabs_api_key},
                data={"model_id": "scribe_v1"},
                files={"file": (filename or "recording.webm", audio_bytes, clean_mime)},
            )
    except httpx.HTTPError as exc:
        logger.warning("ElevenLabs STT network error: %s", exc)
        raise VoiceServiceError("Failed to connect to ElevenLabs speech-to-text service.") from exc

    if resp.status_code != 200:
        logger.warning("ElevenLabs STT returned status %d", resp.status_code)
        raise VoiceServiceError(
            f"ElevenLabs speech-to-text failed (HTTP {resp.status_code}). Check your API key and audio format."
        )

    data = resp.json()
    transcript = str(data.get("text", "")).strip()
    if not transcript:
        raise VoiceServiceError("No speech could be transcribed from the audio recording.")
    return transcript, "elevenlabs"


def synthesize_speech_elevenlabs(text: str) -> Tuple[str, str, str]:
    """Convert AI response text into MP3 audio via ElevenLabs TTS. Returns (base64_audio, mime_type, mode)."""
    if not text.strip():
        raise VoiceServiceError("Cannot synthesize empty text.")
    if not settings.elevenlabs_configured:
        raise VoiceServiceError(
            "ElevenLabs API credentials (ELEVENLABS_API_KEY) are not configured on the backend."
        )

    voice_id = settings.elevenlabs_voice_id
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}"
    try:
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(
                url,
                headers={
                    "xi-api-key": settings.elevenlabs_api_key,
                    "Accept": "audio/mpeg",
                    "Content-Type": "application/json",
                },
                json={
                    "text": text[:2500],
                    "model_id": "eleven_multilingual_v2",
                },
            )
    except httpx.HTTPError as exc:
        logger.warning("ElevenLabs TTS network error: %s", exc)
        raise VoiceServiceError("Failed to connect to ElevenLabs text-to-speech service.") from exc

    if resp.status_code != 200:
        logger.warning("ElevenLabs TTS returned status %d", resp.status_code)
        raise VoiceServiceError(f"ElevenLabs text-to-speech failed (HTTP {resp.status_code}).")

    b64 = base64.b64encode(resp.content).decode("utf-8")
    return b64, "audio/mpeg", "elevenlabs"
