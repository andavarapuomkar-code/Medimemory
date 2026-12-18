import {
  Appointment,
  AppNotification,
  AuditLogEntry,
  EmergencyCard,
  FamilyProfile,
  HealthEvent,
  MedicalDocument,
  Medication,
  UserProfile,
} from "../../types";

export const DEMO_USER: UserProfile = {
  id: "demo-user-aarav",
  email: "aarav.sharma.demo@medimemory.local",
  full_name: "Aarav Sharma (Demo)",
  phone: "+91-98480-00112",
  preferred_language: "en",
  auth_provider: "demo-local",
  created_at: "2026-11-01T09:00:00Z",
};

export const DEMO_DOCUMENTS: MedicalDocument[] = [
  {
    id: "demo-doc-1",
    document_name: "Demo_CBC_Blood_Report_Nov2026.pdf",
    file_type: "PDF",
    mime_type: "application/pdf",
    file_size: 184320,
    category: "Blood Test",
    document_date: "2026-11-18",
    upload_timestamp: "2026-11-18T10:15:00Z",
    processing_status: "Verified",
    verification_status: "Verified",
    page_count: 1,
    extraction_method: "Demo data (simulated PyPDF)",
    error_message: "",
    verified_at: "2026-11-18T10:20:00Z",
    chunk_count: 1,
    extracted_text: `[Page 1]
DEMO DATA - FICTIONAL LABORATORY REPORT
Patient: Aarav Sharma (Demo) | Date: 2026-11-18
Lab: Sunrise Diagnostic Center (Fictional)
Hemoglobin (Hb): 13.9 g/dL (Reference: 13.0 - 17.0 g/dL)
Blood Group: O Positive (O+)
Fasting Blood Glucose: 96 mg/dL (Reference: 70 - 99 mg/dL)
Platelet Count: 245,000 /uL
WBC Count: 6,800 /uL`,
  },
  {
    id: "demo-doc-2",
    document_name: "Demo_Cardiology_Summary_Oct2026.pdf",
    file_type: "PDF",
    mime_type: "application/pdf",
    file_size: 215040,
    category: "Medical Report",
    document_date: "2026-10-12",
    upload_timestamp: "2026-10-12T15:30:00Z",
    processing_status: "Verified",
    verification_status: "Verified",
    page_count: 1,
    extraction_method: "Demo data (simulated PyPDF)",
    error_message: "",
    verified_at: "2026-10-12T15:35:00Z",
    chunk_count: 1,
    extracted_text: `[Page 1]
DEMO DATA - FICTIONAL OUTPATIENT CONSULTATION NOTE
Clinician: Dr. Kavita Rao | Date: 2026-10-12
Recorded Blood Pressure: 122/78 mmHg
Resting Heart Rate: 74 bpm
Total Cholesterol: 178 mg/dL
Notes: Routine annual preventive health review. Follow-up advised in 3 months.`,
  },
  {
    id: "demo-doc-3",
    document_name: "Demo_Vitamin_Panel_Pending.png",
    file_type: "PNG",
    mime_type: "image/png",
    file_size: 312000,
    category: "Blood Test",
    document_date: "2026-12-05",
    upload_timestamp: "2026-12-05T11:00:00Z",
    processing_status: "Needs Review",
    verification_status: "Unverified",
    page_count: 1,
    extraction_method: "Demo data (simulated OCR)",
    error_message: "",
    verified_at: null,
    chunk_count: 0,
    extracted_text: `[Page 1 - Simulated OCR]
DEMO DATA - UNVERIFIED SAMPLE
Vitamin D (25-OH): 28 ng/mL
Vitamin B12: 410 pg/mL
(Review and click Verify Document before AI Assistant can use this record.)`,
  },
];

export const DEMO_MEDICATIONS: Medication[] = [
  {
    id: "demo-med-1",
    medication_name: "Atorvastatin (Demo)",
    dosage: "10 mg",
    frequency: "Once daily at bedtime",
    status: "Active",
    notes: "Demo data — recorded from fictional consultation note",
    created_at: "2026-10-12T16:00:00Z",
    updated_at: "2026-10-12T16:00:00Z",
    reminders: [
      {
        id: "demo-rem-1",
        medication_id: "demo-med-1",
        medication_name: "Atorvastatin (Demo)",
        reminder_time: "21:30",
        schedule: "daily",
        enabled: true,
        last_notification_status: "Demo reminder active",
        created_at: "2026-10-12T16:05:00Z",
      },
    ],
  },
  {
    id: "demo-med-2",
    medication_name: "Vitamin D3 Supplement (Demo)",
    dosage: "1000 IU",
    frequency: "Once daily after breakfast",
    status: "Active",
    notes: "Demo data — fictional wellness supplement",
    created_at: "2026-11-18T11:00:00Z",
    updated_at: "2026-11-18T11:00:00Z",
    reminders: [],
  },
];

export const DEMO_APPOINTMENTS: Appointment[] = [
  {
    id: "demo-appt-1",
    doctor_name: "Dr. Kavita Rao (Demo)",
    appointment_date: "2026-12-28",
    appointment_time: "10:30",
    reason: "Quarterly preventive health & lab report review",
    status: "Upcoming",
    location: "City Care Clinic (Demo)",
    notes: "Bring verified CBC report",
    created_at: "2026-12-01T09:00:00Z",
  },
  {
    id: "demo-appt-2",
    doctor_name: "Dr. Suresh Menon (Demo)",
    appointment_date: "2026-10-12",
    appointment_time: "15:00",
    reason: "Annual cardiology screening",
    status: "Completed",
    location: "Heart & Wellness Center (Demo)",
    notes: "Completed",
    created_at: "2026-10-01T09:00:00Z",
  },
];

export const DEMO_FAMILY: FamilyProfile[] = [
  {
    id: "demo-fam-1",
    name: "Ananya Sharma (Demo)",
    relationship: "Spouse",
    date_of_birth: "1996-04-14",
    notes: "Demo family contact profile (owner-scoped metadata only)",
    created_at: "2026-11-02T10:00:00Z",
  },
  {
    id: "demo-fam-2",
    name: "Raghav Sharma (Demo)",
    relationship: "Father",
    date_of_birth: "1964-08-22",
    notes: "Demo family profile",
    created_at: "2026-11-03T10:00:00Z",
  },
];

export const DEMO_TIMELINE: HealthEvent[] = [
  {
    id: "demo-tl-1",
    event_title: "Complete Blood Count Uploaded & Verified (Demo)",
    description: "Demo data: CBC lab report verified and indexed for AI retrieval.",
    event_date: "2026-11-18",
    event_type: "Lab Report",
    created_at: "2026-11-18T10:25:00Z",
  },
  {
    id: "demo-tl-2",
    event_title: "Preventive Health Checkup Completed (Demo)",
    description: "Demo data: Annual checkup with Dr. Kavita Rao.",
    event_date: "2026-10-12",
    event_type: "Consultation",
    created_at: "2026-10-12T16:10:00Z",
  },
];

export const DEMO_EMERGENCY_CARD: EmergencyCard = {
  id: "demo-em-1",
  full_name: "Aarav Sharma (Demo)",
  blood_group: "O+",
  allergies: "Penicillin (Demo data)",
  existing_conditions: "Mild seasonal allergic rhinitis (Demo data)",
  emergency_contact_name: "Ananya Sharma (Demo)",
  emergency_contact_phone: "+91-98480-00119",
  emergency_contact_relationship: "Spouse",
  updated_at: "2026-11-18T10:30:00Z",
};

export const DEMO_NOTIFICATIONS: AppNotification[] = [
  {
    id: "demo-notif-1",
    title: "Document Pending Verification (Demo)",
    message: "Demo_Vitamin_Panel_Pending.png needs your review before the AI assistant can search it.",
    notification_type: "document",
    is_read: false,
    related_entity_type: "document",
    related_entity_id: "demo-doc-3",
    created_at: "2026-12-05T11:05:00Z",
  },
  {
    id: "demo-notif-2",
    title: "Upcoming Appointment (Demo)",
    message: "Reminder: Visit with Dr. Kavita Rao (Demo) on 2026-12-28 at 10:30.",
    notification_type: "appointment",
    is_read: false,
    related_entity_type: "appointment",
    related_entity_id: "demo-appt-1",
    created_at: "2026-12-10T09:00:00Z",
  },
];

export const DEMO_AUDIT: AuditLogEntry[] = [
  {
    id: "demo-audit-1",
    action: "DEMO_SESSION_STARTED",
    resource_type: "session",
    resource_id: "demo-user-aarav",
    status: "success",
    details_summary: "Initialized Local Demonstration Mode with fictional sample data",
    created_at: "2026-12-17T08:00:00Z",
  },
  {
    id: "demo-audit-2",
    action: "DOCUMENT_VERIFIED",
    resource_type: "document",
    resource_id: "demo-doc-1",
    status: "success",
    details_summary: "Verified 'Demo_CBC_Blood_Report_Nov2026.pdf' for AI retrieval",
    created_at: "2026-11-18T10:20:00Z",
  },
];
