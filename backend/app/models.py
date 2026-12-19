"""SQLAlchemy ORM models for MediMemory."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    """Authenticated user profile record (identity derived from Supabase / auth token)."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False, default="MediMemory User")
    phone: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    whatsapp_number: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    whatsapp_notifications_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    email_notifications_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    preferred_language: Mapped[str] = mapped_column(String(20), nullable=False, default="en")
    auth_provider: Mapped[str] = mapped_column(String(32), nullable=False, default="supabase")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    documents: Mapped[list["Document"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    medications: Mapped[list["Medication"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    appointments: Mapped[list["Appointment"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    family_profiles: Mapped[list["FamilyProfile"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    health_events: Mapped[list["HealthEvent"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    emergency_card: Mapped["EmergencyCard | None"] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )
    notifications: Mapped[list["Notification"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    audit_records: Mapped[list["AuditRecord"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class FamilyProfile(Base):
    """Owner-scoped family profile metadata (never grants cross-user medical access)."""

    __tablename__ = "family_profiles"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    relationship_type: Mapped[str] = mapped_column("relationship", String(100), nullable=False)
    date_of_birth: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="family_profiles")


class Document(Base):
    """Uploaded medical document metadata and encrypted extracted full text."""

    __tablename__ = "documents"
    __table_args__ = (
        Index("ix_documents_user_verified", "user_id", "verification_status"),
        Index("ix_documents_user_uploaded", "user_id", "upload_timestamp"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    document_name: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(String(512), nullable=False)
    file_type: Mapped[str] = mapped_column(String(20), nullable=False)  # PDF, PNG, JPEG
    mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    category: Mapped[str] = mapped_column(String(100), nullable=False, default="General Medical Document")
    document_date: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    upload_timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    processing_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="Uploaded"
    )  # Uploaded, Processing, Needs Review, Verified, Failed
    verification_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="Unverified"
    )  # Unverified, Verified
    extracted_text_encrypted: Mapped[str] = mapped_column(Text, nullable=False, default="")
    encrypted_file_data: Mapped[str] = mapped_column(Text, nullable=False, default="")
    page_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    extraction_method: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    error_message: Mapped[str] = mapped_column(Text, nullable=False, default="")
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    user: Mapped["User"] = relationship(back_populates="documents")
    chunks: Mapped[list["DocumentTextChunk"]] = relationship(
        back_populates="document", cascade="all, delete-orphan"
    )


class DocumentTextChunk(Base):
    """Fernet-encrypted text chunk used for verified-only RAG retrieval."""

    __tablename__ = "document_text_chunks"
    __table_args__ = (
        Index("ix_chunks_user_verified", "user_id", "is_verified"),
        Index("ix_chunks_doc_order", "document_id", "chunk_order"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    document_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("documents.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    encrypted_text: Mapped[str] = mapped_column(Text, nullable=False)
    page_reference: Mapped[str] = mapped_column(String(64), nullable=False, default="Page 1")
    chunk_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    document: Mapped["Document"] = relationship(back_populates="chunks")


class Medication(Base):
    """User-recorded medication entry."""

    __tablename__ = "medications"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    medication_name: Mapped[str] = mapped_column(String(200), nullable=False)
    dosage: Mapped[str] = mapped_column(String(100), nullable=False)
    frequency: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="Active")  # Active | Discontinued
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="medications")
    reminders: Mapped[list["MedicationReminder"]] = relationship(
        back_populates="medication", cascade="all, delete-orphan"
    )
    logs: Mapped[list["MedicationLog"]] = relationship(
        back_populates="medication", cascade="all, delete-orphan"
    )


class MedicationReminder(Base):
    """Scheduled medication reminder linked to APScheduler jobs."""

    __tablename__ = "medication_reminders"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    medication_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("medications.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    reminder_time: Mapped[str] = mapped_column(String(16), nullable=False)  # HH:MM
    schedule: Mapped[str] = mapped_column(String(50), nullable=False, default="daily")
    timezone_offset_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_notification_status: Mapped[str] = mapped_column(String(64), nullable=False, default="Scheduled")
    last_triggered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    medication: Mapped["Medication"] = relationship(back_populates="reminders")


class MedicationLog(Base):
    """Audit trail of medication additions, updates, and discontinuations."""

    __tablename__ = "medication_logs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    medication_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("medications.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    logged_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    medication: Mapped["Medication"] = relationship(back_populates="logs")


class Appointment(Base):
    """Doctor appointment record."""

    __tablename__ = "appointments"
    __table_args__ = (Index("ix_appointments_user_date", "user_id", "appointment_date"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    doctor_name: Mapped[str] = mapped_column(String(200), nullable=False)
    appointment_date: Mapped[str] = mapped_column(String(16), nullable=False)  # YYYY-MM-DD
    appointment_time: Mapped[str] = mapped_column(String(16), nullable=False)  # HH:MM
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="Upcoming")
    location: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="appointments")


class HealthEvent(Base):
    """Chronological user-recorded health timeline event."""

    __tablename__ = "health_events"
    __table_args__ = (Index("ix_health_events_user_date", "user_id", "event_date"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    event_title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    event_date: Mapped[str] = mapped_column(String(16), nullable=False)  # YYYY-MM-DD
    event_type: Mapped[str] = mapped_column(String(64), nullable=False, default="General")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="health_events")


class EmergencyCard(Base):
    """Owner-only emergency medical information card."""

    __tablename__ = "emergency_cards"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    blood_group: Mapped[str] = mapped_column(String(20), nullable=False, default="")
    allergies: Mapped[str] = mapped_column(Text, nullable=False, default="")
    existing_conditions: Mapped[str] = mapped_column(Text, nullable=False, default="")
    emergency_contact_name: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    emergency_contact_phone: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    emergency_contact_relationship: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="emergency_card")


class Notification(Base):
    """In-application notification record scoped to a single user."""

    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_read", "user_id", "is_read"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    notification_type: Mapped[str] = mapped_column(String(50), nullable=False, default="system")
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    related_entity_type: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    related_entity_id: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    whatsapp_status: Mapped[str] = mapped_column(String(32), nullable=False, default="disabled")
    whatsapp_error: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    email_status: Mapped[str] = mapped_column(String(32), nullable=False, default="disabled")
    email_error: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="notifications")


class AuditRecord(Base):
    """Security and privacy audit trail without sensitive medical payload or secrets."""

    __tablename__ = "audit_records"
    __table_args__ = (Index("ix_audit_user_created", "user_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    action: Mapped[str] = mapped_column(String(100), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(64), nullable=False)
    resource_id: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="success")
    details_summary: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="audit_records")


class VoiceAsset(Base):
    """Metadata for voice assistant interactions (no raw audio stored unnecessarily)."""

    __tablename__ = "voice_assets"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    direction: Mapped[str] = mapped_column(String(20), nullable=False)  # input | output
    mime_type: Mapped[str] = mapped_column(String(64), nullable=False, default="audio/webm")
    provider: Mapped[str] = mapped_column(String(40), nullable=False, default="elevenlabs")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="completed")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class ChatMessage(Base):
    """Persisted AI assistant conversation history scoped to the authenticated user."""

    __tablename__ = "chat_messages"
    __table_args__ = (Index("ix_chat_user_created", "user_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # user | assistant
    content: Mapped[str] = mapped_column(Text, nullable=False)
    language: Mapped[str] = mapped_column(String(20), nullable=False, default="en")
    sources_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    mode: Mapped[str] = mapped_column(String(32), nullable=False, default="openai")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
