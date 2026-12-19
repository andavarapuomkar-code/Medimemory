"""Pydantic v2 request and response schemas for MediMemory."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, List, Optional

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator


def _ensure_utc(value: datetime) -> datetime:
    """Ensure SQLite-retrieved naive datetimes serialize with UTC timezone info."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


UTCDatetime = Annotated[datetime, AfterValidator(_ensure_utc)]


class UserProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    phone: str
    whatsapp_number: str = ""
    whatsapp_notifications_enabled: bool = False
    email_notifications_enabled: bool = True
    preferred_language: str
    auth_provider: str
    created_at: UTCDatetime


class UserProfileUpdate(BaseModel):
    full_name: str = Field(min_length=1, max_length=200)
    phone: str = Field(default="", max_length=50)
    whatsapp_number: Optional[str] = Field(default=None, max_length=50)
    whatsapp_notifications_enabled: Optional[bool] = None
    email_notifications_enabled: Optional[bool] = None
    preferred_language: str = Field(default="en", pattern="^(en|te|hi)$")


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    document_name: str
    file_type: str
    mime_type: str
    file_size: int
    category: str
    document_date: str
    upload_timestamp: UTCDatetime
    processing_status: str
    verification_status: str
    page_count: int
    extraction_method: str
    error_message: str
    verified_at: Optional[UTCDatetime] = None


class DocumentDetailOut(DocumentOut):
    extracted_text: str = ""
    chunk_count: int = 0


class DocumentVerifyRequest(BaseModel):
    extracted_text: str = Field(min_length=1)
    category: Optional[str] = Field(default=None, max_length=100)
    document_date: Optional[str] = Field(default=None, max_length=32)
    verify: bool = True
    extraction_method: Optional[str] = Field(default=None, max_length=64)


class SourceReference(BaseModel):
    document_id: str
    document_name: str
    document_date: str
    category: str
    page_reference: str
    excerpt: str


class AIChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    language: str = Field(default="en", pattern="^(en|te|hi|auto)$")
    notify_whatsapp: Optional[bool] = None
    notify_email: Optional[bool] = None


class AIChatResponse(BaseModel):
    answer: str
    language: str
    mode: str
    grounded: bool
    sources: List[SourceReference]
    disclaimer: str
    whatsapp_status: str = "disabled"
    whatsapp_detail: str = ""
    email_status: str = "disabled"
    email_detail: str = ""


class ChatHistoryItem(BaseModel):
    id: str
    role: str
    content: str
    language: str
    sources: List[SourceReference]
    mode: str
    created_at: UTCDatetime


class VoiceTranscribeResponse(BaseModel):
    transcript: str
    mode: str
    language: str


class VoiceSpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=3000)


class VoiceAskResponse(BaseModel):
    transcript: str
    answer: str
    language: str
    mode: str
    audio_base64: Optional[str] = None
    audio_mime_type: Optional[str] = None
    tts_status: str
    sources: List[SourceReference]
    disclaimer: str


class MedicationCreate(BaseModel):
    medication_name: str = Field(min_length=1, max_length=200)
    dosage: str = Field(min_length=1, max_length=100)
    frequency: str = Field(min_length=1, max_length=120)
    notes: str = Field(default="", max_length=1000)


class MedicationUpdate(BaseModel):
    medication_name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    dosage: Optional[str] = Field(default=None, min_length=1, max_length=100)
    frequency: Optional[str] = Field(default=None, min_length=1, max_length=120)
    status: Optional[str] = Field(default=None, pattern="^(Active|Discontinued)$")
    notes: Optional[str] = Field(default=None, max_length=1000)


class ReminderCreate(BaseModel):
    medication_id: str
    reminder_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    schedule: str = Field(default="daily", pattern="^(daily|weekdays|weekly|custom)$")
    timezone_offset_minutes: int = Field(default=0, ge=-720, le=840)
    enabled: bool = True


class ReminderUpdate(BaseModel):
    reminder_time: Optional[str] = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    schedule: Optional[str] = Field(default=None, pattern="^(daily|weekdays|weekly|custom)$")
    timezone_offset_minutes: Optional[int] = Field(default=None, ge=-720, le=840)
    enabled: Optional[bool] = None


class ReminderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    medication_id: str
    medication_name: str = ""
    reminder_time: str
    schedule: str
    timezone_offset_minutes: int = 0
    enabled: bool
    last_notification_status: str
    last_triggered_at: Optional[UTCDatetime] = None
    created_at: UTCDatetime


class MedicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    medication_name: str
    dosage: str
    frequency: str
    status: str
    notes: str
    created_at: UTCDatetime
    updated_at: UTCDatetime
    reminders: List[ReminderOut] = []


class AppointmentCreate(BaseModel):
    doctor_name: str = Field(min_length=1, max_length=200)
    appointment_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    appointment_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    reason: str = Field(min_length=1, max_length=1000)
    location: str = Field(default="", max_length=200)
    notes: str = Field(default="", max_length=1000)


class AppointmentUpdate(BaseModel):
    doctor_name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    appointment_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    appointment_time: Optional[str] = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    reason: Optional[str] = Field(default=None, min_length=1, max_length=1000)
    status: Optional[str] = Field(default=None, pattern="^(Upcoming|Completed|Cancelled)$")
    location: Optional[str] = Field(default=None, max_length=200)
    notes: Optional[str] = Field(default=None, max_length=1000)


class AppointmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    doctor_name: str
    appointment_date: str
    appointment_time: str
    reason: str
    status: str
    location: str
    notes: str
    created_at: UTCDatetime


class FamilyProfileCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    relationship: str = Field(min_length=1, max_length=100)
    date_of_birth: str = Field(default="", max_length=32)
    notes: str = Field(default="", max_length=1000)


class FamilyProfileUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    relationship: Optional[str] = Field(default=None, min_length=1, max_length=100)
    date_of_birth: Optional[str] = Field(default=None, max_length=32)
    notes: Optional[str] = Field(default=None, max_length=1000)


class FamilyProfileOut(BaseModel):
    id: str
    name: str
    relationship: str
    date_of_birth: str
    notes: str
    created_at: UTCDatetime


class HealthEventCreate(BaseModel):
    event_title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    event_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    event_type: str = Field(default="General", max_length=64)


class HealthEventUpdate(BaseModel):
    event_title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)
    event_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    event_type: Optional[str] = Field(default=None, max_length=64)


class HealthEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    event_title: str
    description: str
    event_date: str
    event_type: str
    created_at: UTCDatetime


class EmergencyCardUpsert(BaseModel):
    full_name: str = Field(min_length=1, max_length=200)
    blood_group: str = Field(min_length=1, max_length=20)
    allergies: str = Field(default="None reported", max_length=1000)
    existing_conditions: str = Field(default="None reported", max_length=1000)
    emergency_contact_name: str = Field(min_length=1, max_length=200)
    emergency_contact_phone: str = Field(min_length=3, max_length=64)
    emergency_contact_relationship: str = Field(default="Family", max_length=100)

    @field_validator("blood_group")
    @classmethod
    def normalize_blood_group(cls, v: str) -> str:
        return v.strip().upper()


class EmergencyCardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_name: str
    blood_group: str
    allergies: str
    existing_conditions: str
    emergency_contact_name: str
    emergency_contact_phone: str
    emergency_contact_relationship: str
    updated_at: UTCDatetime


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    message: str
    notification_type: str
    is_read: bool
    related_entity_type: str
    related_entity_id: str
    whatsapp_status: str = "disabled"
    whatsapp_error: str = ""
    email_status: str = "disabled"
    email_error: str = ""
    created_at: UTCDatetime


class AuditRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    action: str
    resource_type: str
    resource_id: str
    status: str
    details_summary: str
    created_at: UTCDatetime


class DashboardStats(BaseModel):
    total_documents: int
    verified_documents: int
    active_medications: int
    upcoming_appointments: int
    family_profiles: int
    unread_notifications: int


class DashboardOut(BaseModel):
    user: UserProfileOut
    stats: DashboardStats
    recent_documents: List[DocumentOut]
    upcoming_appointments: List[AppointmentOut]
    medications_overview: List[MedicationOut]
    recent_timeline: List[HealthEventOut]
