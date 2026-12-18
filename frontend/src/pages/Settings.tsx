import React, { useCallback, useEffect, useState } from "react";
import { Mail, MessageCircle, Save, Send, Settings as SettingsIcon, ShieldCheck } from "lucide-react";
import { EmptyState, LoadingState } from "../components/common/CommonUI";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { healthcareService } from "../services/healthcare";
import { AppLanguage, AuditLogEntry } from "../types";

export const Settings: React.FC = () => {
  const { authMode, user, backendHealth, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [whatsappNumber, setWhatsappNumber] = useState(user?.whatsapp_number || "");
  const [whatsappEnabled, setWhatsappEnabled] = useState(
    Boolean(user?.whatsapp_notifications_enabled)
  );
  const [emailEnabled, setEmailEnabled] = useState(
    user?.email_notifications_enabled !== false
  );
  const [preferredLang, setPreferredLang] = useState<AppLanguage>(user?.preferred_language || "en");
  const [saving, setSaving] = useState(false);
  const [testingWa, setTestingWa] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(true);

  const loadAudit = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const items = await healthcareService.listAudit(authMode);
      setAuditLogs(items);
    } catch {
      // ignore
    } finally {
      setLoadingAudit(false);
    }
  }, [authMode]);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setPhone(user.phone);
      setWhatsappNumber(user.whatsapp_number || "");
      setWhatsappEnabled(Boolean(user.whatsapp_notifications_enabled));
      setEmailEnabled(user.email_notifications_enabled !== false);
      setPreferredLang(user.preferred_language);
    }
    loadAudit();
  }, [user, loadAudit]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      showToast("Full name is required.", "error");
      return;
    }
    setSaving(true);
    try {
      await healthcareService.updateProfile(authMode, {
        full_name: fullName.trim(),
        phone: phone.trim(),
        whatsapp_number: whatsappNumber.trim(),
        whatsapp_notifications_enabled: whatsappEnabled,
        email_notifications_enabled: emailEnabled,
        preferred_language: preferredLang,
      });
      await refreshProfile();
      await loadAudit();
      showToast("Profile preferences saved.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save profile.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTestWhatsApp = async () => {
    setTestingWa(true);
    try {
      const res = await healthcareService.testWhatsApp(authMode);
      if (res.whatsapp_status === "sent") {
        showToast(res.detail, "success");
      } else {
        showToast(res.detail, "info");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "WhatsApp test failed.", "error");
    } finally {
      setTestingWa(false);
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    try {
      const res = await healthcareService.testEmail(authMode);
      showToast(res.detail, res.email_status === "sent" ? "success" : "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Email test failed.", "error");
    } finally {
      setTestingEmail(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings & Security Audit Log</h1>
          <p className="page-subtitle">
            Manage account preferences, integration status, and security audit trail.
          </p>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 20, alignItems: "start" }}>
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <SettingsIcon size={18} color="var(--medical-blue)" /> Account Profile
            </h2>
          </div>
          <form onSubmit={handleSaveProfile}>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input className="form-input" value={user?.email || ""} disabled />
            </div>
            <div className="form-group">
              <label className="form-label">Full Name</label>
              <input
                className="form-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Phone Number</label>
              <input
                className="form-input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+919876543210"
              />
            </div>
            <div className="form-group">
              <label className="form-label">WhatsApp Number (with Country Code)</label>
              <input
                className="form-input"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="e.g. +919876543210"
              />
            </div>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: "0.86rem",
                color: "var(--navy)",
                marginBottom: 10,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={emailEnabled}
                onChange={(e) => setEmailEnabled(e.target.checked)}
              />
              Send all MediMemory & AI notifications to my logged-in email ({user?.email})
            </label>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: "0.86rem",
                color: "var(--navy)",
                marginBottom: 14,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={whatsappEnabled}
                onChange={(e) => setWhatsappEnabled(e.target.checked)}
              />
              Also send notifications to WhatsApp (optional)
            </label>
            <div className="form-group">
              <label className="form-label">Preferred AI Language</label>
              <select
                className="form-select"
                value={preferredLang}
                onChange={(e) => setPreferredLang(e.target.value as AppLanguage)}
              >
                <option value="en">English</option>
                <option value="te">Telugu (తెలుగు)</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={16} /> {saving ? "Saving..." : "Save Profile & Alerts"}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={testingEmail}
                onClick={handleTestEmail}
              >
                <Mail size={15} /> {testingEmail ? "Sending..." : "Test Email"}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={testingWa || !whatsappNumber.trim()}
                onClick={handleTestWhatsApp}
              >
                <Send size={15} /> {testingWa ? "Sending..." : "Test WhatsApp"}
              </button>
            </div>
          </form>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <ShieldCheck size={18} color="var(--medical-blue)" /> Integration & Security Status
            </h2>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: "0.88rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Active Session Mode</span>
              <span className="badge badge-info">{authMode}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Backend API Connection</span>
              <span className={`badge ${backendHealth ? "badge-success" : "badge-warning"}`}>
                {backendHealth ? "Connected (FastAPI)" : "Offline / Frontend Demo"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Fernet Text Encryption</span>
              <span
                className={`badge ${
                  backendHealth?.capabilities.fernet_encryption ? "badge-success" : "badge-muted"
                }`}
              >
                {backendHealth?.capabilities.fernet_encryption
                  ? "Enabled (Backend)"
                  : "Demo Mode Only"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Supabase Auth</span>
              <span
                className={`badge ${
                  backendHealth?.capabilities.supabase_auth ? "badge-success" : "badge-warning"
                }`}
              >
                {backendHealth?.capabilities.supabase_auth ? "Configured" : "Not Configured"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>OpenAI RAG</span>
              <span
                className={`badge ${
                  backendHealth?.capabilities.openai_rag ? "badge-success" : "badge-warning"
                }`}
              >
                {backendHealth?.capabilities.openai_rag ? "Configured" : "Demo Extractive Mode"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>ElevenLabs Voice</span>
              <span
                className={`badge ${
                  backendHealth?.capabilities.elevenlabs_voice ? "badge-success" : "badge-warning"
                }`}
              >
                {backendHealth?.capabilities.elevenlabs_voice ? "Configured" : "Browser Demo Speech"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Document Image OCR</span>
              <span
                className={`badge ${
                  backendHealth?.capabilities.tesseract_ocr ||
                  backendHealth?.capabilities.windows_ocr
                    ? "badge-success"
                    : "badge-warning"
                }`}
              >
                {backendHealth?.capabilities.tesseract_ocr
                  ? "Tesseract Installed"
                  : backendHealth?.capabilities.windows_ocr
                    ? "Windows WinRT OCR Ready"
                    : "Not Installed"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>
                <Mail size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                Email Delivery API
              </span>
              <span
                className={`badge ${
                  backendHealth?.capabilities.email_notifications
                    ? "badge-success"
                    : "badge-warning"
                }`}
              >
                {backendHealth?.capabilities.email_notifications
                  ? `Connected (${backendHealth.capabilities.email_provider})`
                  : "SMTP Keys Needed"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>
                <MessageCircle size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                WhatsApp Delivery API
              </span>
              <span
                className={`badge ${
                  backendHealth?.capabilities.whatsapp_notifications
                    ? "badge-success"
                    : "badge-warning"
                }`}
              >
                {backendHealth?.capabilities.whatsapp_notifications
                  ? `Connected (${backendHealth.capabilities.whatsapp_provider})`
                  : "Provider Keys Needed"}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Audit Log */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <ShieldCheck size={18} color="var(--medical-blue)" /> Security & Privacy Audit Log
          </h2>
          <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
            Sensitive medical payloads, passwords, and API keys are never logged.
          </span>
        </div>
        {loadingAudit ? (
          <LoadingState label="Loading audit records..." />
        ) : auditLogs.length === 0 ? (
          <EmptyState
            title="No audit events yet"
            description="Key document, medication, and security actions are recorded here."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Resource</th>
                  <th>Summary</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <span className="badge badge-info">{entry.action}</span>
                    </td>
                    <td>{entry.resource_type}</td>
                    <td>{entry.details_summary}</td>
                    <td style={{ whiteSpace: "nowrap", color: "var(--text-muted)" }}>
                      {new Date(entry.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
