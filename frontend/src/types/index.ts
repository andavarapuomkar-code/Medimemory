export type AppLanguage = "en" | "te" | "hi";

export type AuthMode = "supabase" | "demo-backend" | "demo-local";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  whatsapp_number?: string;
  whatsapp_notifications_enabled?: boolean;
  email_notifications_enabled?: boolean;
  preferred_language: AppLanguage;
  auth_provider: string;
  created_at: string;
}

export type DocumentProcessingStatus =
  | "Uploaded"
  | "Processing"
  | "Needs Review"
  | "Verified"
  | "Failed";

export type VerificationStatus = "Unverified" | "Verified";

export interface MedicalDocument {
  id: string;
  document_name: string;
  file_type: "PDF" | "PNG" | "JPEG";
  mime_type: string;
  file_size: number;
  category: string;
  document_date: string;
  upload_timestamp: string;
  processing_status: DocumentProcessingStatus;
  verification_status: VerificationStatus;
  page_count: number;
  extraction_method: string;
  error_message: string;
  verified_at?: string | null;
  extracted_text?: string;
  chunk_count?: number;
}

export interface SourceReference {
  document_id: string;
  document_name: string;
  document_date: string;
  category: string;
  page_reference: string;
  excerpt: string;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  language: AppLanguage;
  sources: SourceReference[];
  mode: string;
  created_at: string;
}

export interface AIChatReply {
  answer: string;
  language: AppLanguage;
  mode: string;
  grounded: boolean;
  sources: SourceReference[];
  disclaimer: string;
  whatsapp_status?: string;
  whatsapp_detail?: string;
  email_status?: string;
  email_detail?: string;
}

export interface VoiceAskReply {
  transcript: string;
  answer: string;
  language: AppLanguage;
  mode: string;
  audio_base64?: string | null;
  audio_mime_type?: string | null;
  tts_status: string;
  sources: SourceReference[];
  disclaimer: string;
  whatsapp_status?: string;
  whatsapp_detail?: string;
  email_status?: string;
  email_detail?: string;
}

export interface MedicationReminder {
  id: string;
  medication_id: string;
  medication_name: string;
  reminder_time: string;
  schedule: "daily" | "weekdays" | "weekly" | "custom";
  timezone_offset_minutes?: number;
  enabled: boolean;
  last_notification_status: string;
  last_triggered_at?: string | null;
  created_at: string;
}

export interface Medication {
  id: string;
  medication_name: string;
  dosage: string;
  frequency: string;
  status: "Active" | "Discontinued";
  notes: string;
  created_at: string;
  updated_at: string;
  reminders: MedicationReminder[];
}

export interface Appointment {
  id: string;
  doctor_name: string;
  appointment_date: string;
  appointment_time: string;
  reason: string;
  status: "Upcoming" | "Completed" | "Cancelled";
  location: string;
  notes: string;
  created_at: string;
}

export interface FamilyProfile {
  id: string;
  name: string;
  relationship: string;
  date_of_birth: string;
  notes: string;
  created_at: string;
}

export interface HealthEvent {
  id: string;
  event_title: string;
  description: string;
  event_date: string;
  event_type: string;
  created_at: string;
}

export interface EmergencyCard {
  id: string;
  full_name: string;
  blood_group: string;
  allergies: string;
  existing_conditions: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  emergency_contact_relationship: string;
  updated_at: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  related_entity_type: string;
  related_entity_id: string;
  whatsapp_status?: string;
  whatsapp_error?: string;
  email_status?: string;
  email_error?: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  resource_type: string;
  resource_id: string;
  status: string;
  details_summary: string;
  created_at: string;
}

export interface DashboardData {
  user: UserProfile;
  stats: {
    total_documents: number;
    verified_documents: number;
    active_medications: number;
    upcoming_appointments: number;
    family_profiles: number;
    unread_notifications: number;
  };
  recent_documents: MedicalDocument[];
  upcoming_appointments: Appointment[];
  medications_overview: Medication[];
  recent_timeline: HealthEvent[];
}

export interface BackendHealth {
  status: string;
  app: string;
  demo_mode: boolean;
  capabilities: {
    supabase_auth: boolean;
    openai_rag: boolean;
    elevenlabs_voice: boolean;
    tesseract_ocr: boolean;
    windows_ocr?: boolean;
    fernet_encryption: boolean;
    neo4j_graph: boolean;
    email_notifications?: boolean;
    email_provider?: string;
    whatsapp_notifications?: boolean;
    whatsapp_provider?: string;
    database_backend?: "postgresql" | "sqlite";
    database_persistent?: boolean;
  };
}
