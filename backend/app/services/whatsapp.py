"""WhatsApp notification delivery service (Twilio WhatsApp API & Meta WhatsApp Cloud API)."""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass

import httpx

from app.config import settings

logger = logging.getLogger("medimemory.whatsapp")

_DIGITS_RE = re.compile(r"\d+")


@dataclass(frozen=True)
class WhatsAppDispatchResult:
    status: str  # sent | not_configured | failed | invalid_number
    provider: str
    detail: str = ""


def normalize_whatsapp_number(raw: str) -> str:
    """Normalize a phone/WhatsApp number to E.164 (+<country><number>) when valid."""
    cleaned = raw.strip()
    if not cleaned:
        return ""
    # Strip optional whatsapp: prefix
    if cleaned.lower().startswith("whatsapp:"):
        cleaned = cleaned.split(":", 1)[1].strip()
    digits = "".join(_DIGITS_RE.findall(cleaned))
    if not (8 <= len(digits) <= 15):
        return ""
    return f"+{digits}"


def get_whatsapp_provider() -> str:
    if settings.twilio_whatsapp_configured:
        return "twilio"
    if settings.meta_whatsapp_configured:
        return "meta_cloud"
    if settings.callmebot_whatsapp_configured:
        return "callmebot"
    return "unconfigured"


def send_whatsapp_message(to_number: str, message_text: str) -> WhatsAppDispatchResult:
    """Deliver a WhatsApp notification via Twilio or Meta WhatsApp Cloud API."""
    normalized = normalize_whatsapp_number(to_number)
    if not normalized:
        return WhatsAppDispatchResult(
            status="invalid_number",
            provider=get_whatsapp_provider(),
            detail="Invalid WhatsApp number. Include country code, e.g. +919876543210.",
        )

    body = message_text.strip()[:1500]
    if not body:
        return WhatsAppDispatchResult(
            status="failed",
            provider=get_whatsapp_provider(),
            detail="Message body is empty.",
        )

    if settings.twilio_whatsapp_configured:
        return _send_via_twilio(normalized, body)

    if settings.meta_whatsapp_configured:
        return _send_via_meta_cloud(normalized, body)

    if settings.callmebot_whatsapp_configured:
        return _send_via_callmebot(normalized, body)

    return WhatsAppDispatchResult(
        status="not_configured",
        provider="unconfigured",
        detail=(
            "WhatsApp API credentials are not configured on the backend. "
            "Add CALLMEBOT_APIKEY (free 30-second setup), TWILIO_*, or WHATSAPP_CLOUD_* in backend/.env for automatic delivery."
        ),
    )


def _send_via_twilio(to_number: str, body: str) -> WhatsAppDispatchResult:
    sid = settings.twilio_account_sid
    token = settings.twilio_auth_token
    sender = settings.twilio_whatsapp_from.strip()
    if not sender.lower().startswith("whatsapp:"):
        sender = f"whatsapp:{normalize_whatsapp_number(sender) or sender}"

    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(
                url,
                auth=(sid, token),
                data={
                    "From": sender,
                    "To": f"whatsapp:{to_number}",
                    "Body": body,
                },
            )
    except httpx.HTTPError as exc:
        logger.warning("Twilio WhatsApp network error: %s", exc)
        return WhatsAppDispatchResult(
            status="failed",
            provider="twilio",
            detail="Could not reach Twilio WhatsApp API.",
        )

    if resp.status_code not in {200, 201}:
        logger.warning("Twilio WhatsApp returned HTTP %d", resp.status_code)
        return WhatsAppDispatchResult(
            status="failed",
            provider="twilio",
            detail=f"Twilio WhatsApp delivery failed (HTTP {resp.status_code}).",
        )

    return WhatsAppDispatchResult(
        status="sent",
        provider="twilio",
        detail=f"Delivered to {to_number} via Twilio WhatsApp.",
    )


def _send_via_meta_cloud(to_number: str, body: str) -> WhatsAppDispatchResult:
    phone_id = settings.whatsapp_phone_number_id
    token = settings.whatsapp_cloud_token
    digits_only = to_number.lstrip("+")
    url = f"https://graph.facebook.com/v20.0/{phone_id}/messages"
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(
                url,
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                },
                json={
                    "messaging_product": "whatsapp",
                    "to": digits_only,
                    "type": "text",
                    "text": {"preview_url": False, "body": body},
                },
            )
    except httpx.HTTPError as exc:
        logger.warning("Meta WhatsApp Cloud API network error: %s", exc)
        return WhatsAppDispatchResult(
            status="failed",
            provider="meta_cloud",
            detail="Could not reach Meta WhatsApp Cloud API.",
        )

    if resp.status_code not in {200, 201}:
        logger.warning("Meta WhatsApp Cloud API returned HTTP %d", resp.status_code)
        return WhatsAppDispatchResult(
            status="failed",
            provider="meta_cloud",
            detail=f"Meta WhatsApp delivery failed (HTTP {resp.status_code}).",
        )

    return WhatsAppDispatchResult(
        status="sent",
        provider="meta_cloud",
        detail=f"Delivered to {to_number} via Meta WhatsApp Cloud API.",
    )


def _send_via_callmebot(to_number: str, body: str) -> WhatsAppDispatchResult:
    url = "https://api.callmebot.com/whatsapp.php"
    try:
        with httpx.Client(timeout=12.0) as client:
            resp = client.get(
                url,
                params={
                    "phone": to_number,
                    "text": body,
                    "apikey": settings.callmebot_apikey,
                },
            )
    except httpx.HTTPError as exc:
        logger.warning("CallMeBot WhatsApp network error: %s", exc)
        return WhatsAppDispatchResult(
            status="failed",
            provider="callmebot",
            detail="Could not reach CallMeBot WhatsApp API.",
        )

    if resp.status_code != 200 or "error" in resp.text.lower():
        logger.warning("CallMeBot WhatsApp returned HTTP %d", resp.status_code)
        return WhatsAppDispatchResult(
            status="failed",
            provider="callmebot",
            detail=f"CallMeBot WhatsApp delivery failed (HTTP {resp.status_code}). Verify your phone & CALLMEBOT_APIKEY.",
        )

    return WhatsAppDispatchResult(
        status="sent",
        provider="callmebot",
        detail=f"Delivered to {to_number} via CallMeBot WhatsApp.",
    )
