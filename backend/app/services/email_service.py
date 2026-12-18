"""Email notification delivery service (SMTP with STARTTLS and optional Resend API)."""

from __future__ import annotations

import html
import logging
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage

import httpx

from app.config import settings

logger = logging.getLogger("medimemory.email")


@dataclass(frozen=True)
class EmailDispatchResult:
    status: str  # sent | not_configured | failed | skipped
    provider: str
    detail: str = ""


def get_email_provider() -> str:
    if settings.smtp_configured:
        return "smtp"
    if settings.resend_configured:
        return "resend"
    return "unconfigured"


def send_email_notification(
    to_email: str,
    subject: str,
    body_text: str,
) -> EmailDispatchResult:
    """Deliver a MediMemory notification to the user's logged-in email address."""
    recipient = to_email.strip()
    if not recipient or "@" not in recipient:
        return EmailDispatchResult(
            status="failed",
            provider=get_email_provider(),
            detail="No valid email address is associated with this account.",
        )

    if recipient.endswith(".local"):
        return EmailDispatchResult(
            status="skipped",
            provider=get_email_provider(),
            detail="Local demo placeholder email (.local) skipped. Sign in with a real email address.",
        )

    if settings.smtp_configured:
        return _send_via_smtp(recipient, subject, body_text)

    if settings.resend_configured:
        return _send_via_resend(recipient, subject, body_text)

    return EmailDispatchResult(
        status="not_configured",
        provider="unconfigured",
        detail=(
            "Email SMTP credentials are not configured on the backend. "
            "Add SMTP_USER and SMTP_PASSWORD (Gmail App Password) in backend/.env for automatic email delivery."
        ),
    )


def _build_html_body(subject: str, body_text: str) -> str:
    safe_subject = html.escape(subject)
    safe_body = html.escape(body_text).replace("\n", "<br>")
    return (
        '<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;'
        'padding:24px;background:#f4f8fc;border-radius:14px;border:1px solid #dbe7f3;">'
        '<div style="background:#0a2240;color:#ffffff;padding:16px 20px;border-radius:10px;">'
        '<strong style="font-size:16px;">MediMemory</strong>'
        '<div style="font-size:12px;color:#9dc5ef;margin-top:2px;">Your Health Records. One Secure Memory.</div>'
        "</div>"
        f'<div style="background:#ffffff;padding:20px;border-radius:10px;margin-top:14px;color:#0f172a;">'
        f'<h2 style="margin:0 0 10px;font-size:16px;color:#0a2240;">{safe_subject}</h2>'
        f'<p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">{safe_body}</p>'
        "</div>"
        '<p style="margin:14px 0 0;font-size:11px;color:#64748b;">'
        "Informational alert from MediMemory. Does not replace medical advice."
        "</p></div>"
    )


def _send_via_smtp(to_email: str, subject: str, body_text: str) -> EmailDispatchResult:
    from_addr = settings.smtp_from_email or settings.smtp_user
    msg = EmailMessage()
    msg["Subject"] = f"[MediMemory] {subject}"
    msg["From"] = f"{settings.smtp_from_name} <{from_addr}>"
    msg["To"] = to_email
    msg.set_content(f"{body_text}\n\n— MediMemory (Informational alert only)")
    msg.add_alternative(_build_html_body(subject, body_text), subtype="html")

    try:
        if settings.smtp_port == 465 and not settings.smtp_use_tls:
            with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=15) as server:
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
                if settings.smtp_use_tls:
                    server.starttls()
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
    except smtplib.SMTPAuthenticationError:
        logger.warning("SMTP authentication failed for configured user.")
        return EmailDispatchResult(
            status="failed",
            provider="smtp",
            detail="SMTP login failed. For Gmail, use a 16-character Google App Password (not your regular password).",
        )
    except Exception as exc:
        logger.warning("SMTP delivery error: %s", exc)
        return EmailDispatchResult(
            status="failed",
            provider="smtp",
            detail="Could not deliver email via SMTP. Check SMTP_HOST, SMTP_PORT, and network connectivity.",
        )

    return EmailDispatchResult(
        status="sent",
        provider="smtp",
        detail=f"Email delivered to {to_email}.",
    )


def _send_via_resend(to_email: str, subject: str, body_text: str) -> EmailDispatchResult:
    from_email = settings.resend_from_email or "MediMemory <onboarding@resend.dev>"
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {settings.resend_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": from_email,
                    "to": [to_email],
                    "subject": f"[MediMemory] {subject}",
                    "text": body_text,
                    "html": _build_html_body(subject, body_text),
                },
            )
    except httpx.HTTPError as exc:
        logger.warning("Resend network error: %s", exc)
        return EmailDispatchResult(
            status="failed",
            provider="resend",
            detail="Could not reach Resend email API.",
        )

    if resp.status_code not in {200, 201}:
        logger.warning("Resend returned HTTP %d", resp.status_code)
        return EmailDispatchResult(
            status="failed",
            provider="resend",
            detail=f"Resend email delivery failed (HTTP {resp.status_code}).",
        )

    return EmailDispatchResult(
        status="sent",
        provider="resend",
        detail=f"Email delivered to {to_email} via Resend.",
    )
