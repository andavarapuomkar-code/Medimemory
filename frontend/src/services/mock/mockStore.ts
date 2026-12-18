import {
  AIChatReply,
  AppLanguage,
  AppNotification,
  Appointment,
  AuditLogEntry,
  ChatMessageItem,
  DashboardData,
  EmergencyCard,
  FamilyProfile,
  HealthEvent,
  MedicalDocument,
  Medication,
  MedicationReminder,
  SourceReference,
  UserProfile,
  VoiceAskReply,
} from "../../types";
import {
  DEMO_APPOINTMENTS,
  DEMO_AUDIT,
  DEMO_DOCUMENTS,
  DEMO_EMERGENCY_CARD,
  DEMO_FAMILY,
  DEMO_MEDICATIONS,
  DEMO_NOTIFICATIONS,
  DEMO_TIMELINE,
  DEMO_USER,
} from "./demoData";

interface MockState {
  user: UserProfile;
  documents: MedicalDocument[];
  medications: Medication[];
  appointments: Appointment[];
  family: FamilyProfile[];
  timeline: HealthEvent[];
  emergencyCard: EmergencyCard;
  notifications: AppNotification[];
  audit: AuditLogEntry[];
  chatHistory: ChatMessageItem[];
}

const STORAGE_KEY = "medimemory_demo_state_v1";

function createInitialState(customUser?: Partial<UserProfile>): MockState {
  return {
    user: { ...DEMO_USER, ...customUser },
    documents: structuredClone(DEMO_DOCUMENTS),
    medications: structuredClone(DEMO_MEDICATIONS),
    appointments: structuredClone(DEMO_APPOINTMENTS),
    family: structuredClone(DEMO_FAMILY),
    timeline: structuredClone(DEMO_TIMELINE),
    emergencyCard: structuredClone(DEMO_EMERGENCY_CARD),
    notifications: structuredClone(DEMO_NOTIFICATIONS),
    audit: structuredClone(DEMO_AUDIT),
    chatHistory: [],
  };
}

function loadState(): MockState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as MockState;
    }
  } catch {
    // ignore storage errors
  }
  const initial = createInitialState();
  saveState(initial);
  return initial;
}

function saveState(state: MockState): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota issues
  }
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

const DISCLAIMER =
  "Demo Mode Notice: Responses are generated locally from verified demo records only. MediMemory does not diagnose conditions, prescribe medications, or recommend dosage changes.";

const MULTILINGUAL_HINTS: Record<string, string[]> = {
  "రక్త": ["blood", "hemoglobin", "group"],
  "హిమోగ్లోబిన్": ["hemoglobin", "hb"],
  "గ్రూప్": ["group", "blood"],
  "రక్తం": ["blood", "hemoglobin", "group"],
  "నివేదిక": ["report", "cbc", "blood"],
  "रक्त": ["blood", "hemoglobin", "group"],
  "हीमोग्लोबिन": ["hemoglobin", "hb"],
  "ब्लड": ["blood", "group"],
  "रिपोर्ट": ["report", "cbc"],
};

function expandTerms(question: string): string[] {
  const base = question
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097F\u0C00-\u0C7F]+/)
    .filter((w) => w.length >= 2);
  const out = new Set<string>(base);
  for (const w of base) {
    for (const h of MULTILINGUAL_HINTS[w] ?? []) {
      out.add(h);
    }
  }
  return Array.from(out);
}

export const mockStore = {
  reset(customUser?: Partial<UserProfile>): UserProfile {
    const state = createInitialState(customUser);
    saveState(state);
    return state.user;
  },

  addAudit(action: string, resourceType: string, resourceId: string, detailsSummary: string): void {
    const state = loadState();
    state.audit.unshift({
      id: uid("audit"),
      action,
      resource_type: resourceType,
      resource_id: resourceId,
      status: "success",
      details_summary: detailsSummary,
      created_at: nowIso(),
    });
    saveState(state);
  },

  getProfile(): UserProfile {
    return loadState().user;
  },

  updateProfile(patch: Partial<UserProfile>): UserProfile {
    const state = loadState();
    state.user = { ...state.user, ...patch };
    saveState(state);
    this.addAudit("PROFILE_UPDATED", "user", state.user.id, "Updated demo user profile");
    return state.user;
  },

  getDashboard(): DashboardData {
    const s = loadState();
    return {
      user: s.user,
      stats: {
        total_documents: s.documents.length,
        verified_documents: s.documents.filter((d) => d.verification_status === "Verified").length,
        active_medications: s.medications.filter((m) => m.status === "Active").length,
        upcoming_appointments: s.appointments.filter((a) => a.status === "Upcoming").length,
        family_profiles: s.family.length,
        unread_notifications: s.notifications.filter((n) => !n.is_read).length,
      },
      recent_documents: s.documents.slice(0, 5),
      upcoming_appointments: s.appointments.filter((a) => a.status === "Upcoming").slice(0, 5),
      medications_overview: s.medications.slice(0, 5),
      recent_timeline: [...s.timeline]
        .sort((a, b) => b.event_date.localeCompare(a.event_date))
        .slice(0, 5),
    };
  },

  listDocuments(): MedicalDocument[] {
    return loadState().documents;
  },

  getDocument(id: string): MedicalDocument {
    const doc = loadState().documents.find((d) => d.id === id);
    if (!doc) throw new Error("Document not found");
    return doc;
  },

  async uploadDocument(file: File, category: string, documentDate: string): Promise<MedicalDocument> {
    const maxBytes = 10 * 1024 * 1024;
    if (file.size === 0) throw new Error("Uploaded file is empty.");
    if (file.size > maxBytes) throw new Error("File exceeds maximum 10 MB upload limit.");

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    let fileType: "PDF" | "PNG" | "JPEG";
    if (file.type === "application/pdf" || ext === "pdf") fileType = "PDF";
    else if (file.type === "image/png" || ext === "png") fileType = "PNG";
    else if (file.type === "image/jpeg" || ext === "jpg" || ext === "jpeg") fileType = "JPEG";
    else throw new Error("Unsupported file type. Only PDF, PNG, and JPEG are allowed.");

    await new Promise((r) => setTimeout(r, 450));

    const simulatedText = `[Page 1 - Simulated ${fileType === "PDF" ? "PDF Extraction" : "OCR"} (Demo Mode)]\nDocument: ${file.name}\nCategory: ${category}\nDate: ${documentDate || new Date().toISOString().slice(0, 10)}\n\nDemo extracted content placeholder. Edit this text if needed and click "Verify Document" to enable AI retrieval.`;

    const newDoc: MedicalDocument = {
      id: uid("doc"),
      document_name: file.name,
      file_type: fileType,
      mime_type: file.type || (fileType === "PDF" ? "application/pdf" : "image/png"),
      file_size: file.size,
      category,
      document_date: documentDate || new Date().toISOString().slice(0, 10),
      upload_timestamp: nowIso(),
      processing_status: "Needs Review",
      verification_status: "Unverified",
      page_count: 1,
      extraction_method: "Demo data (simulated client-side extraction)",
      error_message: "",
      verified_at: null,
      chunk_count: 0,
      extracted_text: simulatedText,
    };

    const state = loadState();
    state.documents.unshift(newDoc);
    state.notifications.unshift({
      id: uid("notif"),
      title: "Document Uploaded (Demo)",
      message: `'${newDoc.document_name}' needs review and verification before AI retrieval.`,
      notification_type: "document",
      is_read: false,
      related_entity_type: "document",
      related_entity_id: newDoc.id,
      created_at: nowIso(),
    });
    saveState(state);
    this.addAudit("DOCUMENT_UPLOADED", "document", newDoc.id, `Uploaded demo document '${newDoc.document_name}'`);
    return newDoc;
  },

  verifyDocument(
    id: string,
    extractedText: string,
    category?: string,
    documentDate?: string,
    verify = true
  ): MedicalDocument {
    const state = loadState();
    const doc = state.documents.find((d) => d.id === id);
    if (!doc) throw new Error("Document not found");
    doc.extracted_text = extractedText.trim();
    if (category) doc.category = category;
    if (documentDate !== undefined) doc.document_date = documentDate;
    doc.verification_status = verify ? "Verified" : "Unverified";
    doc.processing_status = verify ? "Verified" : "Needs Review";
    doc.verified_at = verify ? nowIso() : null;
    doc.chunk_count = verify ? Math.max(1, Math.ceil(doc.extracted_text.length / 600)) : 0;
    saveState(state);
    this.addAudit(
      verify ? "DOCUMENT_VERIFIED" : "DOCUMENT_TEXT_SAVED",
      "document",
      doc.id,
      `${verify ? "Verified" : "Saved"} '${doc.document_name}'`
    );
    return doc;
  },

  deleteDocument(id: string): void {
    const state = loadState();
    const doc = state.documents.find((d) => d.id === id);
    state.documents = state.documents.filter((d) => d.id !== id);
    saveState(state);
    this.addAudit("DOCUMENT_DELETED", "document", id, `Deleted '${doc?.document_name ?? id}'`);
  },

  askAI(question: string, language: AppLanguage): AIChatReply {
    const state = loadState();
    const verifiedDocs = state.documents.filter((d) => d.verification_status === "Verified");
    const qLower = question.toLowerCase();

    if (
      ["diagnose", "what disease", "prescribe", "dosage", "what medicine should"].some((k) =>
        qLower.includes(k)
      )
    ) {
      const msg: Record<AppLanguage, string> = {
        en: "[Demo Mode] I cannot diagnose conditions, prescribe medicines, or recommend dosage changes. I can only display information recorded in your verified documents.",
        te: "[డెమో మోడ్] నేను వ్యాధులను నిర్ధారించలేను, మందులు సూచించలేను లేదా మోతాదు మార్పులు చెప్పలేను. మీ ధృవీకరించబడిన రికార్డులలో ఉన్న సమాచారాన్ని మాత్రమే చూపించగలను.",
        hi: "[डेमो मोड] मैं किसी बीमारी का निदान नहीं कर सकता, दवा नहीं लिख सकता, और खुराक बदलने की सलाह नहीं दे सकता। मैं केवल आपके सत्यापित रिकॉर्ड की जानकारी दिखा सकता हूँ।",
      };
      return this._persistChat(state, question, msg[language], language, [], false);
    }

    if (verifiedDocs.length === 0) {
      const msg: Record<AppLanguage, string> = {
        en: "[Demo Mode] No verified medical documents were found. Please upload and verify a document first.",
        te: "[డెమో మోడ్] ధృవీకరించబడిన వైద్య పత్రాలు కనుగొనబడలేదు. దయచేసి ముందుగా ఒక పత్రాన్ని ధృవీకరించండి.",
        hi: "[डेमो मोड] कोई सत्यापित मेडिकल दस्तावेज़ नहीं मिला। कृपया पहले किसी दस्तावेज़ को सत्यापित करें।",
      };
      return this._persistChat(state, question, msg[language], language, [], false);
    }

    if (qLower.includes("what medical documents") || qLower.includes("uploaded")) {
      const list = verifiedDocs
        .map((d) => `• ${d.document_name} (${d.category}, ${d.document_date})`)
        .join("\n");
      const prefix: Record<AppLanguage, string> = {
        en: "[Demo Mode] Your verified medical documents:\n",
        te: "[డెమో మోడ్] మీ ధృవీకరించబడిన వైద్య పత్రాలు:\n",
        hi: "[डेमो मोड] आपके सत्यापित मेडिकल दस्तावेज़:\n",
      };
      const sources: SourceReference[] = verifiedDocs.map((d) => ({
        document_id: d.id,
        document_name: d.document_name,
        document_date: d.document_date,
        category: d.category,
        page_reference: "Page 1",
        excerpt: (d.extracted_text ?? "").slice(0, 140),
      }));
      return this._persistChat(state, question, prefix[language] + list, language, sources, true);
    }

    const terms = expandTerms(question);
    const scored = verifiedDocs
      .map((doc) => {
        const text = `${doc.document_name} ${doc.category} ${doc.extracted_text ?? ""}`.toLowerCase();
        const hits = terms.filter((t) => text.includes(t)).length;
        return { doc, hits };
      })
      .filter((x) => x.hits > 0 || qLower.includes("summarize") || qLower.includes("latest"))
      .sort((a, b) => b.hits - a.hits);

    if (scored.length === 0) {
      const msg: Record<AppLanguage, string> = {
        en: "[Demo Mode] No verified medical record matching that query was found. Unverified records are excluded.",
        te: "[డెమో మోడ్] మీ ప్రశ్నకు సరిపోయే ధృవీకరించబడిన రికార్డు కనుగొనబడలేదు.",
        hi: "[डेमो मोड] आपके प्रश्न से मेल खाने वाला कोई सत्यापित रिकॉर्ड नहीं मिला।",
      };
      return this._persistChat(state, question, msg[language], language, [], false);
    }

    const best = scored[0].doc;
    const lines = (best.extracted_text ?? "").split("\n").filter((l) => l.trim());
    const matchedLines = lines.filter((l) => terms.some((t) => l.toLowerCase().includes(t)));
    const snippet = (matchedLines.length > 0 ? matchedLines : lines).slice(0, 5).join("\n");

    const header: Record<AppLanguage, string> = {
      en: `[Demo Mode - Record-Grounded] From '${best.document_name}' (${best.document_date}):\n`,
      te: `[డెమో మోడ్] '${best.document_name}' (${best.document_date}) నుండి నమోదైన సమాచారం:\n`,
      hi: `[डेमो मोड] '${best.document_name}' (${best.document_date}) से दर्ज जानकारी:\n`,
    };
    const sources: SourceReference[] = [
      {
        document_id: best.id,
        document_name: best.document_name,
        document_date: best.document_date,
        category: best.category,
        page_reference: "Page 1",
        excerpt: snippet,
      },
    ];
    return this._persistChat(state, question, header[language] + snippet, language, sources, true);
  },

  _persistChat(
    state: MockState,
    question: string,
    answer: string,
    language: AppLanguage,
    sources: SourceReference[],
    grounded: boolean
  ): AIChatReply {
    state.chatHistory.push(
      {
        id: uid("msg"),
        role: "user",
        content: question,
        language,
        sources: [],
        mode: "demo_local",
        created_at: nowIso(),
      },
      {
        id: uid("msg"),
        role: "assistant",
        content: answer,
        language,
        sources,
        mode: "demo_local",
        created_at: nowIso(),
      }
    );
    saveState(state);
    this.addAudit("AI_ASSISTANT_QUERY", "ai_chat", "", `Demo AI query (${language})`);
    return { answer, language, mode: "demo_local", grounded, sources, disclaimer: DISCLAIMER };
  },

  getChatHistory(): ChatMessageItem[] {
    return loadState().chatHistory;
  },

  clearChatHistory(): void {
    const state = loadState();
    state.chatHistory = [];
    saveState(state);
  },

  askVoiceDemo(transcript: string, language: AppLanguage): VoiceAskReply {
    const reply = this.askAI(transcript, language);
    return {
      transcript,
      answer: reply.answer,
      language: reply.language,
      mode: "demo_browser_speech",
      audio_base64: null,
      audio_mime_type: null,
      tts_status: "browser_speech_demo",
      sources: reply.sources,
      disclaimer: reply.disclaimer,
    };
  },

  listMedications(): Medication[] {
    return loadState().medications;
  },

  createMedication(payload: {
    medication_name: string;
    dosage: string;
    frequency: string;
    notes: string;
  }): Medication {
    const state = loadState();
    const med: Medication = {
      id: uid("med"),
      medication_name: payload.medication_name,
      dosage: payload.dosage,
      frequency: payload.frequency,
      status: "Active",
      notes: payload.notes,
      created_at: nowIso(),
      updated_at: nowIso(),
      reminders: [],
    };
    state.medications.unshift(med);
    saveState(state);
    this.addAudit("MEDICATION_CREATED", "medication", med.id, `Added '${med.medication_name}'`);
    return med;
  },

  updateMedication(id: string, patch: Partial<Medication>): Medication {
    const state = loadState();
    const med = state.medications.find((m) => m.id === id);
    if (!med) throw new Error("Medication not found");
    const prev = med.status;
    Object.assign(med, patch, { updated_at: nowIso() });
    if (patch.status === "Discontinued" && prev !== "Discontinued") {
      med.reminders = med.reminders.map((r) => ({
        ...r,
        enabled: false,
        last_notification_status: "Paused (Discontinued)",
      }));
      state.notifications.unshift({
        id: uid("notif"),
        title: "Medication Discontinued",
        message: `${med.medication_name} was marked discontinued.`,
        notification_type: "medication_status",
        is_read: false,
        related_entity_type: "medication",
        related_entity_id: med.id,
        created_at: nowIso(),
      });
    }
    saveState(state);
    this.addAudit("MEDICATION_UPDATED", "medication", med.id, `Updated '${med.medication_name}' (${med.status})`);
    return med;
  },

  deleteMedication(id: string): void {
    const state = loadState();
    state.medications = state.medications.filter((m) => m.id !== id);
    saveState(state);
    this.addAudit("MEDICATION_DELETED", "medication", id, "Deleted medication");
  },

  createReminder(payload: {
    medication_id: string;
    reminder_time: string;
    schedule: "daily" | "weekdays" | "weekly" | "custom";
    enabled: boolean;
  }): MedicationReminder {
    const state = loadState();
    const med = state.medications.find((m) => m.id === payload.medication_id);
    if (!med) throw new Error("Medication not found");
    if (
      med.reminders.some(
        (r) => r.reminder_time === payload.reminder_time && r.schedule === payload.schedule
      )
    ) {
      throw new Error("A reminder for this medication, time, and schedule already exists.");
    }
    const rem: MedicationReminder = {
      id: uid("rem"),
      medication_id: med.id,
      medication_name: med.medication_name,
      reminder_time: payload.reminder_time,
      schedule: payload.schedule,
      enabled: payload.enabled,
      last_notification_status: payload.enabled ? "Scheduled (Demo)" : "Disabled",
      created_at: nowIso(),
    };
    med.reminders.push(rem);
    saveState(state);
    this.addAudit("REMINDER_CREATED", "reminder", rem.id, `Created reminder for '${med.medication_name}'`);
    return rem;
  },

  updateReminder(id: string, patch: Partial<MedicationReminder>): MedicationReminder {
    const state = loadState();
    for (const med of state.medications) {
      const rem = med.reminders.find((r) => r.id === id);
      if (rem) {
        Object.assign(rem, patch);
        rem.last_notification_status = rem.enabled ? "Scheduled (Demo)" : "Disabled";
        saveState(state);
        return rem;
      }
    }
    throw new Error("Reminder not found");
  },

  deleteReminder(id: string): void {
    const state = loadState();
    for (const med of state.medications) {
      med.reminders = med.reminders.filter((r) => r.id !== id);
    }
    saveState(state);
  },

  listAppointments(): Appointment[] {
    return loadState().appointments;
  },

  createAppointment(payload: Omit<Appointment, "id" | "status" | "created_at">): Appointment {
    const state = loadState();
    const appt: Appointment = {
      id: uid("appt"),
      ...payload,
      status: "Upcoming",
      created_at: nowIso(),
    };
    state.appointments.unshift(appt);
    state.notifications.unshift({
      id: uid("notif"),
      title: "Appointment Scheduled",
      message: `Visit with ${appt.doctor_name} on ${appt.appointment_date} at ${appt.appointment_time}.`,
      notification_type: "appointment",
      is_read: false,
      related_entity_type: "appointment",
      related_entity_id: appt.id,
      created_at: nowIso(),
    });
    saveState(state);
    this.addAudit("APPOINTMENT_CREATED", "appointment", appt.id, `Scheduled ${appt.doctor_name}`);
    return appt;
  },

  updateAppointment(id: string, patch: Partial<Appointment>): Appointment {
    const state = loadState();
    const appt = state.appointments.find((a) => a.id === id);
    if (!appt) throw new Error("Appointment not found");
    Object.assign(appt, patch);
    saveState(state);
    return appt;
  },

  deleteAppointment(id: string): void {
    const state = loadState();
    state.appointments = state.appointments.filter((a) => a.id !== id);
    saveState(state);
  },

  listFamily(): FamilyProfile[] {
    return loadState().family;
  },

  createFamily(payload: Omit<FamilyProfile, "id" | "created_at">): FamilyProfile {
    const state = loadState();
    const item: FamilyProfile = { id: uid("fam"), ...payload, created_at: nowIso() };
    state.family.unshift(item);
    saveState(state);
    this.addAudit("FAMILY_PROFILE_CREATED", "family_profile", item.id, `Added family member (${item.relationship})`);
    return item;
  },

  updateFamily(id: string, patch: Partial<FamilyProfile>): FamilyProfile {
    const state = loadState();
    const item = state.family.find((f) => f.id === id);
    if (!item) throw new Error("Family profile not found");
    Object.assign(item, patch);
    saveState(state);
    return item;
  },

  deleteFamily(id: string): void {
    const state = loadState();
    state.family = state.family.filter((f) => f.id !== id);
    saveState(state);
  },

  listTimeline(order: "asc" | "desc" = "desc"): HealthEvent[] {
    const items = [...loadState().timeline];
    items.sort((a, b) =>
      order === "asc"
        ? a.event_date.localeCompare(b.event_date)
        : b.event_date.localeCompare(a.event_date)
    );
    return items;
  },

  createTimeline(payload: Omit<HealthEvent, "id" | "created_at">): HealthEvent {
    const state = loadState();
    const ev: HealthEvent = { id: uid("tl"), ...payload, created_at: nowIso() };
    state.timeline.unshift(ev);
    saveState(state);
    return ev;
  },

  updateTimeline(id: string, patch: Partial<HealthEvent>): HealthEvent {
    const state = loadState();
    const ev = state.timeline.find((e) => e.id === id);
    if (!ev) throw new Error("Event not found");
    Object.assign(ev, patch);
    saveState(state);
    return ev;
  },

  deleteTimeline(id: string): void {
    const state = loadState();
    state.timeline = state.timeline.filter((e) => e.id !== id);
    saveState(state);
  },

  getEmergencyCard(): EmergencyCard {
    return loadState().emergencyCard;
  },

  updateEmergencyCard(payload: Omit<EmergencyCard, "id" | "updated_at">): EmergencyCard {
    const state = loadState();
    state.emergencyCard = {
      ...state.emergencyCard,
      ...payload,
      blood_group: payload.blood_group.toUpperCase(),
      updated_at: nowIso(),
    };
    saveState(state);
    this.addAudit("EMERGENCY_CARD_UPDATED", "emergency_card", state.emergencyCard.id, "Updated emergency medical card");
    return state.emergencyCard;
  },

  listNotifications(): AppNotification[] {
    return loadState().notifications;
  },

  markNotificationRead(id: string): AppNotification {
    const state = loadState();
    const n = state.notifications.find((item) => item.id === id);
    if (!n) throw new Error("Notification not found");
    n.is_read = true;
    saveState(state);
    return n;
  },

  markAllNotificationsRead(): void {
    const state = loadState();
    state.notifications.forEach((n) => {
      n.is_read = true;
    });
    saveState(state);
  },

  deleteNotification(id: string): void {
    const state = loadState();
    state.notifications = state.notifications.filter((n) => n.id !== id);
    saveState(state);
  },

  listAudit(): AuditLogEntry[] {
    return loadState().audit;
  },
};
