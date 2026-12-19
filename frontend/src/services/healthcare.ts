import {
  AIChatReply,
  AppLanguage,
  AppNotification,
  Appointment,
  AuditLogEntry,
  AuthMode,
  ChatMessageItem,
  DashboardData,
  EmergencyCard,
  FamilyProfile,
  HealthEvent,
  MedicalDocument,
  Medication,
  MedicationReminder,
  UserProfile,
  VoiceAskReply,
} from "../types";
import { apiClient } from "./api";
import { mockStore } from "./mock/mockStore";

function useMock(mode: AuthMode | null): boolean {
  return mode === "demo-local";
}

export const healthcareService = {
  async getDashboard(mode: AuthMode | null): Promise<DashboardData> {
    if (useMock(mode)) return mockStore.getDashboard();
    const { data } = await apiClient.get<DashboardData>("/api/dashboard");
    return data;
  },

  async getProfile(mode: AuthMode | null): Promise<UserProfile> {
    if (useMock(mode)) return mockStore.getProfile();
    const { data } = await apiClient.get<UserProfile>("/api/profile");
    return data;
  },

  async updateProfile(
    mode: AuthMode | null,
    payload: {
      full_name: string;
      phone: string;
      whatsapp_number?: string;
      whatsapp_notifications_enabled?: boolean;
      email_notifications_enabled?: boolean;
      preferred_language: AppLanguage;
    }
  ): Promise<UserProfile> {
    if (useMock(mode)) return mockStore.updateProfile(payload);
    const { data } = await apiClient.put<UserProfile>("/api/profile", payload);
    return data;
  },

  async listDocuments(mode: AuthMode | null): Promise<MedicalDocument[]> {
    if (useMock(mode)) return mockStore.listDocuments();
    const { data } = await apiClient.get<MedicalDocument[]>("/api/documents");
    return data;
  },

  async getDocument(mode: AuthMode | null, id: string): Promise<MedicalDocument> {
    if (useMock(mode)) return mockStore.getDocument(id);
    const { data } = await apiClient.get<MedicalDocument>(`/api/documents/${id}`);
    return data;
  },

  async uploadDocument(
    mode: AuthMode | null,
    file: File,
    category: string,
    documentDate: string,
    onProgress?: (pct: number) => void
  ): Promise<MedicalDocument> {
    if (useMock(mode)) {
      onProgress?.(40);
      const doc = await mockStore.uploadDocument(file, category, documentDate);
      onProgress?.(100);
      return doc;
    }
    const formData = new FormData();
    formData.append("file", file);
    formData.append("category", category);
    formData.append("document_date", documentDate);
    const { data } = await apiClient.post<MedicalDocument>("/api/documents/upload", formData, {
      onUploadProgress: (evt) => {
        if (evt.total && onProgress) {
          onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    });
    return data;
  },

  async verifyDocument(
    mode: AuthMode | null,
    id: string,
    payload: {
      extracted_text: string;
      category?: string;
      document_date?: string;
      verify: boolean;
      extraction_method?: string;
    }
  ): Promise<MedicalDocument> {
    if (useMock(mode)) {
      return mockStore.verifyDocument(
        id,
        payload.extracted_text,
        payload.category,
        payload.document_date,
        payload.verify
      );
    }
    const { data } = await apiClient.put<MedicalDocument>(`/api/documents/${id}/verify`, payload);
    return data;
  },

  async reprocessDocument(mode: AuthMode | null, id: string): Promise<MedicalDocument> {
    if (useMock(mode)) {
      return mockStore.getDocument(id);
    }
    const { data } = await apiClient.post<MedicalDocument>(`/api/documents/${id}/reprocess`);
    return data;
  },

  async fetchDocumentBlob(mode: AuthMode | null, id: string): Promise<Blob | null> {
    if (useMock(mode)) {
      return null;
    }
    const resp = await apiClient.get(`/api/documents/${id}/download`, { responseType: "blob" });
    return resp.data as Blob;
  },

  async deleteDocument(mode: AuthMode | null, id: string): Promise<void> {
    if (useMock(mode)) {
      mockStore.deleteDocument(id);
      return;
    }
    await apiClient.delete(`/api/documents/${id}`);
  },

  async downloadDocument(mode: AuthMode | null, doc: MedicalDocument): Promise<void> {
    if (useMock(mode)) {
      const blob = new Blob([doc.extracted_text || "Demo document"], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${doc.document_name}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const resp = await apiClient.get(`/api/documents/${doc.id}/download`, { responseType: "blob" });
    const url = URL.createObjectURL(resp.data);
    const a = document.createElement("a");
    a.href = url;
    a.download = doc.document_name;
    a.click();
    URL.revokeObjectURL(url);
  },

  async askAI(
    mode: AuthMode | null,
    question: string,
    language: AppLanguage,
    notifyWhatsapp?: boolean,
    notifyEmail?: boolean
  ): Promise<AIChatReply> {
    if (useMock(mode)) return mockStore.askAI(question, language);
    const { data } = await apiClient.post<AIChatReply>("/api/ai/chat", {
      question,
      language,
      notify_whatsapp: notifyWhatsapp,
      notify_email: notifyEmail,
    });
    return data;
  },

  async sendAIToEmail(
    mode: AuthMode | null,
    message: string
  ): Promise<{ email_status: string; provider: string; detail: string }> {
    if (useMock(mode)) {
      return {
        email_status: "not_configured",
        provider: "demo",
        detail: "Demo mode: connect backend with SMTP credentials for automated email delivery.",
      };
    }
    const { data } = await apiClient.post<{
      email_status: string;
      provider: string;
      detail: string;
    }>("/api/ai/send-email", { message });
    return data;
  },

  async sendAIToWhatsApp(
    mode: AuthMode | null,
    message: string
  ): Promise<{ whatsapp_status: string; provider: string; detail: string }> {
    if (useMock(mode)) {
      return {
        whatsapp_status: "not_configured",
        provider: "demo",
        detail: "Demo mode: use the Open in WhatsApp link or connect the FastAPI backend with Twilio/Meta credentials.",
      };
    }
    const { data } = await apiClient.post<{
      whatsapp_status: string;
      provider: string;
      detail: string;
    }>("/api/ai/send-whatsapp", { message });
    return data;
  },

  async getChatHistory(mode: AuthMode | null): Promise<ChatMessageItem[]> {
    if (useMock(mode)) return mockStore.getChatHistory();
    const { data } = await apiClient.get<ChatMessageItem[]>("/api/ai/history");
    return data;
  },

  async clearChatHistory(mode: AuthMode | null): Promise<void> {
    if (useMock(mode)) {
      mockStore.clearChatHistory();
      return;
    }
    await apiClient.delete("/api/ai/history");
  },

  async askVoice(
    mode: AuthMode | null,
    audioBlob: Blob | null,
    transcriptOverride: string,
    language: AppLanguage
  ): Promise<VoiceAskReply> {
    if (useMock(mode)) {
      return mockStore.askVoiceDemo(transcriptOverride, language);
    }
    const formData = new FormData();
    if (audioBlob) {
      formData.append("audio", audioBlob, "recording.webm");
    }
    if (transcriptOverride) {
      formData.append("transcript_override", transcriptOverride);
    }
    formData.append("language", language);
    const { data } = await apiClient.post<VoiceAskReply>("/api/voice/ask", formData);
    return data;
  },

  async listMedications(mode: AuthMode | null): Promise<Medication[]> {
    if (useMock(mode)) return mockStore.listMedications();
    const { data } = await apiClient.get<Medication[]>("/api/medications");
    return data;
  },

  async createMedication(
    mode: AuthMode | null,
    payload: { medication_name: string; dosage: string; frequency: string; notes: string }
  ): Promise<Medication> {
    if (useMock(mode)) return mockStore.createMedication(payload);
    const { data } = await apiClient.post<Medication>("/api/medications", payload);
    return data;
  },

  async updateMedication(
    mode: AuthMode | null,
    id: string,
    payload: Partial<Medication>
  ): Promise<Medication> {
    if (useMock(mode)) return mockStore.updateMedication(id, payload);
    const { data } = await apiClient.put<Medication>(`/api/medications/${id}`, payload);
    return data;
  },

  async deleteMedication(mode: AuthMode | null, id: string): Promise<void> {
    if (useMock(mode)) {
      mockStore.deleteMedication(id);
      return;
    }
    await apiClient.delete(`/api/medications/${id}`);
  },

  async createReminder(
    mode: AuthMode | null,
    payload: {
      medication_id: string;
      reminder_time: string;
      schedule: "daily" | "weekdays" | "weekly" | "custom";
      timezone_offset_minutes?: number;
      enabled: boolean;
    }
  ): Promise<MedicationReminder> {
    if (useMock(mode)) return mockStore.createReminder(payload);
    const { data } = await apiClient.post<MedicationReminder>("/api/reminders", payload);
    return data;
  },

  async updateReminder(
    mode: AuthMode | null,
    id: string,
    payload: Partial<MedicationReminder>
  ): Promise<MedicationReminder> {
    if (useMock(mode)) return mockStore.updateReminder(id, payload);
    const { data } = await apiClient.put<MedicationReminder>(`/api/reminders/${id}`, payload);
    return data;
  },

  async processDueReminders(mode: AuthMode | null): Promise<{ triggered: number }> {
    if (useMock(mode)) return { triggered: 0 };
    const { data } = await apiClient.post<{ triggered: number }>("/api/reminders/process-due");
    return data;
  },

  async triggerReminder(mode: AuthMode | null, id: string): Promise<MedicationReminder> {
    if (useMock(mode)) return mockStore.updateReminder(id, {});
    const { data } = await apiClient.post<MedicationReminder>(`/api/reminders/${id}/trigger`);
    return data;
  },

  async deleteReminder(mode: AuthMode | null, id: string): Promise<void> {
    if (useMock(mode)) {
      mockStore.deleteReminder(id);
      return;
    }
    await apiClient.delete(`/api/reminders/${id}`);
  },

  async listAppointments(mode: AuthMode | null): Promise<Appointment[]> {
    if (useMock(mode)) return mockStore.listAppointments();
    const { data } = await apiClient.get<Appointment[]>("/api/appointments");
    return data;
  },

  async createAppointment(
    mode: AuthMode | null,
    payload: {
      doctor_name: string;
      appointment_date: string;
      appointment_time: string;
      reason: string;
      location: string;
      notes: string;
    }
  ): Promise<Appointment> {
    if (useMock(mode)) return mockStore.createAppointment(payload);
    const { data } = await apiClient.post<Appointment>("/api/appointments", payload);
    return data;
  },

  async updateAppointment(
    mode: AuthMode | null,
    id: string,
    payload: Partial<Appointment>
  ): Promise<Appointment> {
    if (useMock(mode)) return mockStore.updateAppointment(id, payload);
    const { data } = await apiClient.put<Appointment>(`/api/appointments/${id}`, payload);
    return data;
  },

  async deleteAppointment(mode: AuthMode | null, id: string): Promise<void> {
    if (useMock(mode)) {
      mockStore.deleteAppointment(id);
      return;
    }
    await apiClient.delete(`/api/appointments/${id}`);
  },

  async listFamily(mode: AuthMode | null): Promise<FamilyProfile[]> {
    if (useMock(mode)) return mockStore.listFamily();
    const { data } = await apiClient.get<FamilyProfile[]>("/api/family");
    return data;
  },

  async createFamily(
    mode: AuthMode | null,
    payload: { name: string; relationship: string; date_of_birth: string; notes: string }
  ): Promise<FamilyProfile> {
    if (useMock(mode)) return mockStore.createFamily(payload);
    const { data } = await apiClient.post<FamilyProfile>("/api/family", payload);
    return data;
  },

  async updateFamily(
    mode: AuthMode | null,
    id: string,
    payload: Partial<FamilyProfile>
  ): Promise<FamilyProfile> {
    if (useMock(mode)) return mockStore.updateFamily(id, payload);
    const { data } = await apiClient.put<FamilyProfile>(`/api/family/${id}`, payload);
    return data;
  },

  async deleteFamily(mode: AuthMode | null, id: string): Promise<void> {
    if (useMock(mode)) {
      mockStore.deleteFamily(id);
      return;
    }
    await apiClient.delete(`/api/family/${id}`);
  },

  async listTimeline(mode: AuthMode | null, order: "asc" | "desc" = "desc"): Promise<HealthEvent[]> {
    if (useMock(mode)) return mockStore.listTimeline(order);
    const { data } = await apiClient.get<HealthEvent[]>(`/api/timeline?order=${order}`);
    return data;
  },

  async createTimeline(
    mode: AuthMode | null,
    payload: { event_title: string; description: string; event_date: string; event_type: string }
  ): Promise<HealthEvent> {
    if (useMock(mode)) return mockStore.createTimeline(payload);
    const { data } = await apiClient.post<HealthEvent>("/api/timeline", payload);
    return data;
  },

  async updateTimeline(
    mode: AuthMode | null,
    id: string,
    payload: Partial<HealthEvent>
  ): Promise<HealthEvent> {
    if (useMock(mode)) return mockStore.updateTimeline(id, payload);
    const { data } = await apiClient.put<HealthEvent>(`/api/timeline/${id}`, payload);
    return data;
  },

  async deleteTimeline(mode: AuthMode | null, id: string): Promise<void> {
    if (useMock(mode)) {
      mockStore.deleteTimeline(id);
      return;
    }
    await apiClient.delete(`/api/timeline/${id}`);
  },

  async getEmergencyCard(mode: AuthMode | null): Promise<EmergencyCard | null> {
    if (useMock(mode)) return mockStore.getEmergencyCard();
    const { data } = await apiClient.get<EmergencyCard | null>("/api/emergency-card");
    return data;
  },

  async upsertEmergencyCard(
    mode: AuthMode | null,
    payload: Omit<EmergencyCard, "id" | "updated_at">
  ): Promise<EmergencyCard> {
    if (useMock(mode)) return mockStore.updateEmergencyCard(payload);
    const { data } = await apiClient.put<EmergencyCard>("/api/emergency-card", payload);
    return data;
  },

  async listNotifications(mode: AuthMode | null): Promise<AppNotification[]> {
    if (useMock(mode)) return mockStore.listNotifications();
    const { data } = await apiClient.get<AppNotification[]>("/api/notifications");
    return data;
  },

  async markNotificationRead(mode: AuthMode | null, id: string): Promise<AppNotification> {
    if (useMock(mode)) return mockStore.markNotificationRead(id);
    const { data } = await apiClient.put<AppNotification>(`/api/notifications/${id}/read`);
    return data;
  },

  async markAllNotificationsRead(mode: AuthMode | null): Promise<void> {
    if (useMock(mode)) {
      mockStore.markAllNotificationsRead();
      return;
    }
    await apiClient.put("/api/notifications/read-all");
  },

  async deleteNotification(mode: AuthMode | null, id: string): Promise<void> {
    if (useMock(mode)) {
      mockStore.deleteNotification(id);
      return;
    }
    await apiClient.delete(`/api/notifications/${id}`);
  },

  async testWhatsApp(mode: AuthMode | null): Promise<{
    whatsapp_status: string;
    provider: string;
    detail: string;
    notification?: AppNotification;
  }> {
    if (useMock(mode)) {
      return {
        whatsapp_status: "not_configured",
        provider: "demo",
        detail: "Demo mode: connect backend with Twilio or Meta Cloud API credentials for automated WhatsApp delivery.",
      };
    }
    const { data } = await apiClient.post("/api/notifications/test-whatsapp");
    return data;
  },

  async resendNotificationWhatsApp(
    mode: AuthMode | null,
    id: string
  ): Promise<{
    whatsapp_status: string;
    provider: string;
    detail: string;
    notification?: AppNotification;
  }> {
    if (useMock(mode)) {
      return {
        whatsapp_status: "not_configured",
        provider: "demo",
        detail: "Demo mode: automated API delivery requires backend Twilio/Meta configuration.",
      };
    }
    const { data } = await apiClient.post(`/api/notifications/${id}/resend-whatsapp`);
    return data;
  },

  async testEmail(mode: AuthMode | null): Promise<{
    email_status: string;
    provider: string;
    detail: string;
    notification?: AppNotification;
  }> {
    if (useMock(mode)) {
      return {
        email_status: "not_configured",
        provider: "demo",
        detail: "Demo mode: configure SMTP_USER and SMTP_PASSWORD in backend/.env for real email delivery.",
      };
    }
    const { data } = await apiClient.post("/api/notifications/test-email");
    return data;
  },

  async resendNotificationEmail(
    mode: AuthMode | null,
    id: string
  ): Promise<{
    email_status: string;
    provider: string;
    detail: string;
    notification?: AppNotification;
  }> {
    if (useMock(mode)) {
      return {
        email_status: "not_configured",
        provider: "demo",
        detail: "Demo mode: automated email delivery requires backend SMTP configuration.",
      };
    }
    const { data } = await apiClient.post(`/api/notifications/${id}/resend-email`);
    return data;
  },

  async listAudit(mode: AuthMode | null): Promise<AuditLogEntry[]> {
    if (useMock(mode)) return mockStore.listAudit();
    const { data } = await apiClient.get<AuditLogEntry[]>("/api/audit");
    return data;
  },
};
