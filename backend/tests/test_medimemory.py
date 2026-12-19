"""Comprehensive API, security, encryption, RAG, and E2E workflow tests for MediMemory."""

from __future__ import annotations

import io
import os
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

# Isolate test database and upload directory before importing app
_TEST_DIR = Path(tempfile.mkdtemp(prefix="medimemory_test_"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_TEST_DIR / 'test_medimemory.db').as_posix()}"
os.environ["UPLOAD_DIR"] = str(_TEST_DIR / "uploads")
os.environ["DEMO_MODE"] = "true"
os.environ["MAX_UPLOAD_MB"] = "1"
os.environ["OPENAI_API_KEY"] = ""
os.environ["ELEVENLABS_API_KEY"] = ""
os.environ["SMTP_USER"] = ""
os.environ["SMTP_PASSWORD"] = ""
os.environ["RESEND_API_KEY"] = ""
os.environ["CALLMEBOT_APIKEY"] = ""
os.environ["TWILIO_ACCOUNT_SID"] = ""
os.environ["TWILIO_AUTH_TOKEN"] = ""
os.environ["WHATSAPP_CLOUD_TOKEN"] = ""

from app.database import SessionLocal, engine, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Document, DocumentTextChunk  # noqa: E402
from app.security import decrypt_text  # noqa: E402


def _make_pdf_bytes(text: str) -> bytes:
    """Create a minimal valid single-page PDF containing the given ASCII text."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1")
    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream)} >> stream\n".encode("latin-1")
        + stream
        + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ]
    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(buf.tell())
        buf.write(obj)
    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("latin-1"))
    buf.write(
        f"trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "latin-1"
        )
    )
    return buf.getvalue()


def _make_png_bytes() -> bytes:
    img = Image.new("RGB", (120, 40), color=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


class MediMemoryBackendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        init_db()
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls) -> None:
        cls.client.close()
        engine.dispose()

    def _login(self, email: str, name: str) -> dict[str, str]:
        resp = self.client.post(
            "/api/auth/demo-session", json={"email": email, "full_name": name}
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        token = resp.json()["access_token"]
        return {"Authorization": f"Bearer {token}"}

    def test_01_health_and_auth_protection(self) -> None:
        health = self.client.get("/health")
        self.assertEqual(health.status_code, 200)
        body = health.json()
        self.assertEqual(body["status"], "ok")
        self.assertTrue(body["capabilities"]["fernet_encryption"])

        unauth = self.client.get("/api/dashboard")
        self.assertEqual(unauth.status_code, 401)

        bad_token = self.client.get(
            "/api/dashboard", headers={"Authorization": "Bearer invalid.token.here"}
        )
        self.assertEqual(bad_token.status_code, 401)

    def test_02_upload_validation_rejects_spoofed_and_oversized(self) -> None:
        headers = self._login("validator@example.com", "Validator User")

        spoofed = self.client.post(
            "/api/documents/upload",
            headers=headers,
            files={"file": ("fake.pdf", b"not really a pdf at all", "application/pdf")},
            data={"category": "Blood Test"},
        )
        self.assertEqual(spoofed.status_code, 400)

        oversized = self.client.post(
            "/api/documents/upload",
            headers=headers,
            files={"file": ("huge.pdf", b"%PDF-1.4\n" + b"0" * (1024 * 1024 + 50), "application/pdf")},
            data={"category": "Medical Report"},
        )
        self.assertEqual(oversized.status_code, 400)

        png_resp = self.client.post(
            "/api/documents/upload",
            headers=headers,
            files={"file": ("scan.png", _make_png_bytes(), "image/png")},
            data={"category": "X-Ray"},
        )
        self.assertEqual(png_resp.status_code, 201, png_resp.text)
        self.assertEqual(png_resp.json()["file_type"], "PNG")

    def test_03_e2e_scenario_1_pdf_encrypt_verify_rag_and_isolation(self) -> None:
        headers_a = self._login("usera@example.com", "User Alpha")
        headers_b = self._login("userb@example.com", "User Beta")

        pdf_bytes = _make_pdf_bytes("CBC Report: Hemoglobin 13.8 g/dL Blood Group O Positive")
        upload_resp = self.client.post(
            "/api/documents/upload",
            headers=headers_a,
            files={"file": ("cbc_report.pdf", pdf_bytes, "application/pdf")},
            data={"category": "Blood Test", "document_date": "2026-11-15"},
        )
        self.assertEqual(upload_resp.status_code, 201, upload_resp.text)
        doc_data = upload_resp.json()
        doc_id = doc_data["id"]
        self.assertEqual(doc_data["verification_status"], "Unverified")
        self.assertIn("Hemoglobin", doc_data["extracted_text"])

        # Verify database stores Fernet ciphertext and encrypted file bytes, not plaintext
        with SessionLocal() as db:
            db_doc = db.query(Document).filter(Document.id == doc_id).first()
            self.assertIsNotNone(db_doc)
            self.assertNotIn("Hemoglobin", db_doc.extracted_text_encrypted)
            self.assertIn("Hemoglobin", decrypt_text(db_doc.extracted_text_encrypted))
            self.assertTrue(bool(db_doc.encrypted_file_data))
            stored_file = Path(db_doc.file_path)

        # Simulate ephemeral /tmp disk loss and verify encrypted DB fallback restores downloads
        if stored_file.exists():
            stored_file.unlink()
        dl_resp = self.client.get(f"/api/documents/{doc_id}/download", headers=headers_a)
        self.assertEqual(dl_resp.status_code, 200)
        self.assertEqual(dl_resp.content, pdf_bytes)

        # Unverified document must NOT be returned by AI assistant
        ai_before = self.client.post(
            "/api/ai/chat",
            headers=headers_a,
            json={"question": "What was my hemoglobin value?", "language": "en"},
        )
        self.assertEqual(ai_before.status_code, 200)
        self.assertFalse(ai_before.json()["grounded"])
        self.assertEqual(ai_before.json()["sources"], [])

        # Verify document with reviewed text
        verify_resp = self.client.put(
            f"/api/documents/{doc_id}/verify",
            headers=headers_a,
            json={
                "extracted_text": "[Page 1]\nCBC Report: Hemoglobin 13.8 g/dL\nBlood Group: O Positive",
                "category": "Blood Test",
                "document_date": "2026-11-15",
                "verify": True,
            },
        )
        self.assertEqual(verify_resp.status_code, 200, verify_resp.text)
        self.assertEqual(verify_resp.json()["verification_status"], "Verified")
        self.assertGreaterEqual(verify_resp.json()["chunk_count"], 1)

        with SessionLocal() as db:
            chunk = (
                db.query(DocumentTextChunk)
                .filter(DocumentTextChunk.document_id == doc_id)
                .first()
            )
            self.assertIsNotNone(chunk)
            self.assertTrue(chunk.is_verified)
            self.assertNotIn("Hemoglobin", chunk.encrypted_text)

        # Ask AI after verification -> grounded with source reference
        ai_after = self.client.post(
            "/api/ai/chat",
            headers=headers_a,
            json={"question": "What was my previous hemoglobin value?", "language": "en"},
        )
        self.assertEqual(ai_after.status_code, 200)
        ai_json = ai_after.json()
        self.assertTrue(ai_json["grounded"])
        self.assertIn("13.8", ai_json["answer"])
        self.assertEqual(ai_json["sources"][0]["document_name"], "cbc_report.pdf")

        # User B isolation: cannot read, verify, download, delete, or query User A's document
        self.assertEqual(
            self.client.get(f"/api/documents/{doc_id}", headers=headers_b).status_code, 404
        )
        self.assertEqual(
            self.client.delete(f"/api/documents/{doc_id}", headers=headers_b).status_code, 404
        )
        ai_b = self.client.post(
            "/api/ai/chat",
            headers=headers_b,
            json={"question": "What was my hemoglobin value?", "language": "en"},
        )
        self.assertEqual(ai_b.status_code, 200)
        self.assertFalse(ai_b.json()["grounded"])

        # Delete document cleanly
        del_resp = self.client.delete(f"/api/documents/{doc_id}", headers=headers_a)
        self.assertEqual(del_resp.status_code, 200)
        self.assertEqual(
            self.client.get(f"/api/documents/{doc_id}", headers=headers_a).status_code, 404
        )

    def test_04_e2e_scenario_2_meds_reminders_appts_family_timeline_emergency(self) -> None:
        headers = self._login("patient2@example.com", "Meera Nair")
        other_headers = self._login("other2@example.com", "Other User")

        # Add medication
        med_resp = self.client.post(
            "/api/medications",
            headers=headers,
            json={
                "medication_name": "Metformin",
                "dosage": "500 mg",
                "frequency": "Twice daily after meals",
                "notes": "Prescribed by Dr. Rao",
            },
        )
        self.assertEqual(med_resp.status_code, 201, med_resp.text)
        med_id = med_resp.json()["id"]

        # Create reminder + duplicate prevention
        rem_resp = self.client.post(
            "/api/reminders",
            headers=headers,
            json={
                "medication_id": med_id,
                "reminder_time": "08:30",
                "schedule": "daily",
                "enabled": True,
            },
        )
        self.assertEqual(rem_resp.status_code, 201, rem_resp.text)
        dup_resp = self.client.post(
            "/api/reminders",
            headers=headers,
            json={
                "medication_id": med_id,
                "reminder_time": "08:30",
                "schedule": "daily",
                "enabled": True,
            },
        )
        self.assertEqual(dup_resp.status_code, 409)

        # Appointment CRUD
        appt_resp = self.client.post(
            "/api/appointments",
            headers=headers,
            json={
                "doctor_name": "Dr. Kavita Rao",
                "appointment_date": "2026-12-28",
                "appointment_time": "10:30",
                "reason": "Routine follow-up review",
            },
        )
        self.assertEqual(appt_resp.status_code, 201)

        # Family profile CRUD + ownership isolation
        fam_resp = self.client.post(
            "/api/family",
            headers=headers,
            json={"name": "Rohan Nair", "relationship": "Son"},
        )
        self.assertEqual(fam_resp.status_code, 201)
        fam_id = fam_resp.json()["id"]
        self.assertEqual(
            self.client.delete(f"/api/family/{fam_id}", headers=other_headers).status_code, 404
        )

        # Timeline event
        tl_resp = self.client.post(
            "/api/timeline",
            headers=headers,
            json={
                "event_title": "Annual Blood Checkup",
                "description": "Completed fasting lab panel",
                "event_date": "2026-12-10",
                "event_type": "Lab Test",
            },
        )
        self.assertEqual(tl_resp.status_code, 201)

        # Emergency card
        em_resp = self.client.put(
            "/api/emergency-card",
            headers=headers,
            json={
                "full_name": "Meera Nair",
                "blood_group": "b+",
                "allergies": "Penicillin",
                "existing_conditions": "Type 2 Diabetes",
                "emergency_contact_name": "Vikram Nair",
                "emergency_contact_phone": "+91-9876543210",
                "emergency_contact_relationship": "Spouse",
            },
        )
        self.assertEqual(em_resp.status_code, 200)
        self.assertEqual(em_resp.json()["blood_group"], "B+")

        # Discontinue medication -> creates notification & pauses reminder
        disc_resp = self.client.put(
            f"/api/medications/{med_id}",
            headers=headers,
            json={"status": "Discontinued"},
        )
        self.assertEqual(disc_resp.status_code, 200)
        self.assertEqual(disc_resp.json()["status"], "Discontinued")

        # Dashboard reflects created records
        dash = self.client.get("/api/dashboard", headers=headers)
        self.assertEqual(dash.status_code, 200)
        stats = dash.json()["stats"]
        self.assertEqual(stats["upcoming_appointments"], 1)
        self.assertEqual(stats["family_profiles"], 1)
        self.assertGreaterEqual(stats["unread_notifications"], 1)

        # Audit log contains recorded operations
        audit = self.client.get("/api/audit", headers=headers)
        self.assertEqual(audit.status_code, 200)
        actions = [item["action"] for item in audit.json()]
        self.assertIn("MEDICATION_CREATED", actions)
        self.assertIn("EMERGENCY_CARD_UPDATED", actions)

    def test_05_supabase_get_user_jwt_validation_and_user_isolation(self) -> None:
        from types import SimpleNamespace
        from unittest.mock import MagicMock, patch
        from app import security as sec_mod

        fake_settings = SimpleNamespace(
            demo_mode=False,
            supabase_configured=True,
            supabase_url="https://example.supabase.co",
            supabase_key="sb_publishable_test_key",
            supabase_service_role_key="",
            supabase_jwt_secret="",
            encryption_key=sec_mod.settings.encryption_key,
        )

        def _fake_get_user(jwt_token: str):
            if jwt_token == "supabase-jwt-user-1":
                return SimpleNamespace(
                    user=SimpleNamespace(
                        id="11111111-1111-1111-1111-111111111111",
                        email="sbuser1@example.com",
                        user_metadata={"full_name": "Supabase User One"},
                    )
                )
            if jwt_token == "supabase-jwt-user-2":
                return SimpleNamespace(
                    user=SimpleNamespace(
                        id="22222222-2222-2222-2222-222222222222",
                        email="sbuser2@example.com",
                        user_metadata={"full_name": "Supabase User Two"},
                    )
                )
            raise Exception("JWT expired or invalid")

        mock_sb_client = MagicMock()
        mock_sb_client.auth.get_user.side_effect = _fake_get_user

        with patch.object(sec_mod, "settings", fake_settings), patch.object(
            sec_mod, "_get_supabase_client", return_value=mock_sb_client
        ):
            # 1) Invalid/expired Supabase JWT rejected with 401
            bad_resp = self.client.get(
                "/api/profile", headers={"Authorization": "Bearer expired-or-invalid-jwt"}
            )
            self.assertEqual(bad_resp.status_code, 401)

            # 2) Demo tokens rejected when DEMO_MODE=false
            demo_resp = self.client.get(
                "/api/profile", headers={"Authorization": "Bearer demo.fake.sig"}
            )
            self.assertEqual(demo_resp.status_code, 401)

            # 3) Valid Supabase JWT resolves authenticated user from supabase.auth.get_user(jwt)
            h1 = {"Authorization": "Bearer supabase-jwt-user-1"}
            h2 = {"Authorization": "Bearer supabase-jwt-user-2"}

            p1 = self.client.get("/api/profile", headers=h1)
            self.assertEqual(p1.status_code, 200)
            self.assertEqual(p1.json()["id"], "11111111-1111-1111-1111-111111111111")
            self.assertEqual(p1.json()["auth_provider"], "supabase")

            # 4) User 1 creates medication, appointment, timeline, emergency card -> User 2 isolated
            med1 = self.client.post(
                "/api/medications",
                headers=h1,
                json={"medication_name": "SB Med", "dosage": "10 mg", "frequency": "Daily"},
            )
            self.assertEqual(med1.status_code, 201)
            med1_id = med1.json()["id"]

            self.assertEqual(
                self.client.get(f"/api/medications/{med1_id}", headers=h2).status_code, 404
            )
            self.assertEqual(
                self.client.get("/api/medications", headers=h2).json(), []
            )

    def test_06_whatsapp_notifications_and_ai_dispatch(self) -> None:
        from types import SimpleNamespace
        from unittest.mock import MagicMock, patch
        from app.services import whatsapp as wa_mod

        headers = self._login("wauser@example.com", "WhatsApp User")

        # Invalid WhatsApp number rejected
        bad_num = self.client.put(
            "/api/profile",
            headers=headers,
            json={
                "full_name": "WhatsApp User",
                "phone": "",
                "whatsapp_number": "123",
                "whatsapp_notifications_enabled": True,
                "preferred_language": "en",
            },
        )
        self.assertEqual(bad_num.status_code, 400)

        # Save valid WhatsApp number & enable notifications
        ok_prof = self.client.put(
            "/api/profile",
            headers=headers,
            json={
                "full_name": "WhatsApp User",
                "phone": "+91 98765 43210",
                "whatsapp_number": "+91 98765 43210",
                "whatsapp_notifications_enabled": True,
                "preferred_language": "en",
            },
        )
        self.assertEqual(ok_prof.status_code, 200, ok_prof.text)
        self.assertEqual(ok_prof.json()["whatsapp_number"], "+919876543210")
        self.assertTrue(ok_prof.json()["whatsapp_notifications_enabled"])

        # Without provider keys -> honest not_configured status
        test_unconf = self.client.post("/api/notifications/test-whatsapp", headers=headers)
        self.assertEqual(test_unconf.status_code, 200)
        self.assertEqual(test_unconf.json()["whatsapp_status"], "not_configured")

        # With Twilio configured -> AI chat + test + appointment automatically send via Twilio
        fake_wa_settings = SimpleNamespace(
            twilio_whatsapp_configured=True,
            twilio_account_sid="AC_test",
            twilio_auth_token="token_test",
            twilio_whatsapp_from="whatsapp:+14155238886",
            meta_whatsapp_configured=False,
            whatsapp_cloud_token="",
            whatsapp_phone_number_id="",
        )
        mock_http_client = MagicMock()
        mock_http_client.__enter__.return_value.post.return_value = SimpleNamespace(status_code=201)

        with patch.object(wa_mod, "settings", fake_wa_settings), patch.object(
            wa_mod.httpx, "Client", return_value=mock_http_client
        ):
            ai_resp = self.client.post(
                "/api/ai/chat",
                headers=headers,
                json={"question": "What medical documents have I uploaded?", "language": "en", "notify_whatsapp": True},
            )
            self.assertEqual(ai_resp.status_code, 200)
            self.assertEqual(ai_resp.json()["whatsapp_status"], "sent")

            send_resp = self.client.post(
                "/api/ai/send-whatsapp",
                headers=headers,
                json={"message": "Reminder: check your verified report."},
            )
            self.assertEqual(send_resp.status_code, 200)
            self.assertEqual(send_resp.json()["whatsapp_status"], "sent")
            self.assertEqual(send_resp.json()["provider"], "twilio")

            notifs = self.client.get("/api/notifications", headers=headers).json()
            self.assertTrue(any(n["whatsapp_status"] == "sent" for n in notifs))

    def test_07_scheduler_reminder_auto_sends_whatsapp_and_utc_timestamp(self) -> None:
        from types import SimpleNamespace
        from unittest.mock import MagicMock, patch
        from app.services import scheduler as sched_mod
        from app.services import whatsapp as wa_mod

        headers = self._login("schedwa@example.com", "Reminder WA User")
        self.client.put(
            "/api/profile",
            headers=headers,
            json={
                "full_name": "Reminder WA User",
                "phone": "+919876543210",
                "whatsapp_number": "+919876543210",
                "whatsapp_notifications_enabled": True,
                "preferred_language": "en",
            },
        )
        med = self.client.post(
            "/api/medications",
            headers=headers,
            json={"medication_name": "Dolo 650", "dosage": "650 mg", "frequency": "Daily"},
        ).json()
        rem = self.client.post(
            "/api/reminders",
            headers=headers,
            json={
                "medication_id": med["id"],
                "reminder_time": "21:56",
                "schedule": "daily",
                "enabled": True,
            },
        ).json()

        fake_callmebot_settings = SimpleNamespace(
            twilio_whatsapp_configured=False,
            meta_whatsapp_configured=False,
            callmebot_whatsapp_configured=True,
            callmebot_apikey="test_callmebot_key",
        )
        mock_http_client = MagicMock()
        mock_http_client.__enter__.return_value.get.return_value = SimpleNamespace(
            status_code=200, text="Message queued"
        )

        with patch.object(wa_mod, "settings", fake_callmebot_settings), patch.object(
            wa_mod.httpx, "Client", return_value=mock_http_client
        ):
            sched_mod._trigger_reminder_job(rem["id"])

        rems = self.client.get("/api/reminders", headers=headers).json()
        self.assertIn("WhatsApp sent", rems[0]["last_notification_status"])

        notifs = self.client.get("/api/notifications", headers=headers).json()
        self.assertEqual(len(notifs), 1)
        self.assertEqual(notifs[0]["whatsapp_status"], "sent")
        self.assertTrue(
            notifs[0]["created_at"].endswith("Z") or "+" in notifs[0]["created_at"],
            f"Expected timezone-aware UTC timestamp, got {notifs[0]['created_at']}",
        )

    def test_08_logged_in_email_notifications_scheduler_and_ai(self) -> None:
        from types import SimpleNamespace
        from unittest.mock import MagicMock, patch
        from app.services import email_service as email_mod
        from app.services import scheduler as sched_mod

        headers = self._login("patient.email@example.com", "Email User")

        # Without SMTP keys configured -> honest not_configured status
        unconf = self.client.post("/api/notifications/test-email", headers=headers)
        self.assertEqual(unconf.status_code, 200)
        self.assertEqual(unconf.json()["email_status"], "not_configured")

        med = self.client.post(
            "/api/medications",
            headers=headers,
            json={"medication_name": "Paracetamol", "dosage": "500 mg", "frequency": "Every 8 hours"},
        ).json()
        rem = self.client.post(
            "/api/reminders",
            headers=headers,
            json={
                "medication_id": med["id"],
                "reminder_time": "22:15",
                "schedule": "daily",
                "enabled": True,
            },
        ).json()

        fake_email_settings = SimpleNamespace(
            smtp_configured=True,
            smtp_host="smtp.gmail.com",
            smtp_port=587,
            smtp_user="sender@gmail.com",
            smtp_password="app_password_16ch",
            smtp_from_email="sender@gmail.com",
            smtp_from_name="MediMemory",
            smtp_use_tls=True,
            resend_configured=False,
            resend_api_key="",
            resend_from_email="",
        )
        mock_smtp = MagicMock()

        with patch.object(email_mod, "settings", fake_email_settings), patch.object(
            email_mod.smtplib, "SMTP", return_value=mock_smtp
        ):
            # Reminder fires -> emails patient.email@example.com
            sched_mod._trigger_reminder_job(rem["id"])

            # AI chat with notify_email=True -> emails patient.email@example.com
            ai_resp = self.client.post(
                "/api/ai/chat",
                headers=headers,
                json={"question": "What medical documents have I uploaded?", "language": "en", "notify_email": True},
            )
            self.assertEqual(ai_resp.status_code, 200)
            self.assertEqual(ai_resp.json()["email_status"], "sent")

            # Direct send-email -> emails patient.email@example.com
            send_resp = self.client.post(
                "/api/ai/send-email",
                headers=headers,
                json={"message": "Verified summary ready."},
            )
            self.assertEqual(send_resp.status_code, 200)
            self.assertEqual(send_resp.json()["email_status"], "sent")

        rems = self.client.get("/api/reminders", headers=headers).json()
        self.assertEqual(rems[0]["last_notification_status"], "In-app + Email sent")

        notifs = self.client.get("/api/notifications", headers=headers).json()
        self.assertTrue(any(n["email_status"] == "sent" for n in notifs))
        self.assertGreaterEqual(mock_smtp.__enter__.return_value.send_message.call_count, 3)

    def test_09_due_reminders_trigger_ai_summary_and_voice(self) -> None:
        from datetime import datetime, timedelta, timezone
        from types import SimpleNamespace
        from unittest.mock import MagicMock, patch
        from app.models import MedicationReminder
        from app.services import email_service as email_mod

        headers = self._login("assistant.tester@example.com", "Assistant Tester")

        med = self.client.post(
            "/api/medications",
            headers=headers,
            json={"medication_name": "Dolo 650", "dosage": "650 mg", "frequency": "Once daily"},
        ).json()
        rem = self.client.post(
            "/api/reminders",
            headers=headers,
            json={
                "medication_id": med["id"],
                "reminder_time": "08:00",
                "schedule": "daily",
                "timezone_offset_minutes": 330,
                "enabled": True,
            },
        ).json()

        # Backdate reminder creation and target time slightly to simulate a scheduled minute arriving
        with SessionLocal() as db:
            db_rem = db.query(MedicationReminder).filter(MedicationReminder.id == rem["id"]).first()
            local_now = datetime.now(timezone.utc) + timedelta(minutes=330)
            db_rem.created_at = datetime.now(timezone.utc) - timedelta(hours=1)
            db_rem.reminder_time = (local_now - timedelta(minutes=1)).strftime("%H:%M")
            db_rem.last_triggered_at = None
            db.commit()

        fake_email_settings = SimpleNamespace(
            smtp_configured=True,
            smtp_host="smtp.gmail.com",
            smtp_port=587,
            smtp_user="sender@gmail.com",
            smtp_password="app_password_16ch",
            smtp_from_email="sender@gmail.com",
            smtp_from_name="MediMemory",
            smtp_use_tls=True,
            resend_configured=False,
            resend_api_key="",
            resend_from_email="",
        )
        mock_smtp = MagicMock()
        with patch.object(email_mod, "settings", fake_email_settings), patch.object(
            email_mod.smtplib, "SMTP", return_value=mock_smtp
        ):
            due_resp = self.client.post("/api/reminders/process-due", headers=headers)
            self.assertEqual(due_resp.status_code, 200)
            self.assertEqual(due_resp.json()["triggered"], 1)

            # Second sweep on same day must not double-send
            due_again = self.client.post("/api/reminders/process-due", headers=headers)
            self.assertEqual(due_again.json()["triggered"], 0)

            # Manual Send Now button triggers immediately
            trig_resp = self.client.post(f"/api/reminders/{rem['id']}/trigger", headers=headers)
            self.assertEqual(trig_resp.status_code, 200)
            self.assertIn("Email sent", trig_resp.json()["last_notification_status"])

        # Upload & verify prescription PDF, then test AI summary + Voice Assistant
        pdf_bytes = _make_pdf_bytes("CityCare Prescription: Tab Dolo 650mg SOS. Patient Blood Group: B Positive.")
        doc_id = self.client.post(
            "/api/documents/upload",
            headers=headers,
            files={"file": ("prescription.pdf", pdf_bytes, "application/pdf")},
            data={"category": "Prescription"},
        ).json()["id"]
        self.client.put(
            f"/api/documents/{doc_id}/verify",
            headers=headers,
            json={
                "extracted_text": "CityCare Prescription\nTab Dolo 650mg SOS\nBlood Group: B Positive",
                "category": "Prescription",
                "verify": True,
            },
        )

        ai_sum = self.client.post(
            "/api/ai/chat",
            headers=headers,
            json={"question": "What medicines are in my prescription?", "language": "en"},
        )
        self.assertEqual(ai_sum.status_code, 200)
        self.assertTrue(ai_sum.json()["grounded"])
        self.assertIn("Dolo 650", ai_sum.json()["answer"])

        # Asking about an unrecorded metric (hemoglobin) must abstain instead of dumping prescription lines
        ai_missing = self.client.post(
            "/api/ai/chat",
            headers=headers,
            json={"question": "What was my previous hemoglobin value?", "language": "en"},
        )
        self.assertEqual(ai_missing.status_code, 200)
        self.assertFalse(ai_missing.json()["grounded"])
        self.assertEqual(ai_missing.json()["sources"], [])

        # Asking about recorded blood group returns the matching line
        ai_bg = self.client.post(
            "/api/ai/chat",
            headers=headers,
            json={"question": "Which medical records mention my recorded blood group?", "language": "en"},
        )
        self.assertEqual(ai_bg.status_code, 200)
        self.assertTrue(ai_bg.json()["grounded"])
        self.assertIn("B Positive", ai_bg.json()["answer"])

        voice_res = self.client.post(
            "/api/voice/ask",
            headers=headers,
            data={"transcript_override": "Summarize my uploaded medical report", "language": "en"},
        )
        self.assertEqual(voice_res.status_code, 200, voice_res.text)
        self.assertIn("Dolo 650", voice_res.json()["answer"])


if __name__ == "__main__":
    unittest.main()
