import React, { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Mail,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import { EmptyState, LoadingState } from "../components/common/CommonUI";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { healthcareService } from "../services/healthcare";
import { AppNotification } from "../types";

function buildMailtoLink(email: string, title: string, message: string): string {
  const subject = encodeURIComponent(`[MediMemory] ${title}`);
  const body = encodeURIComponent(message);
  return `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
}

export const Notifications: React.FC = () => {
  const { authMode, user, backendHealth, refreshProfile, refreshUnreadCount } = useAuth();
  const { showToast } = useToast();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(user?.email_notifications_enabled !== false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);

  useEffect(() => {
    if (user) {
      setEmailEnabled(user.email_notifications_enabled !== false);
    }
  }, [user]);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const items = await healthcareService.listNotifications(authMode);
      setNotifications(items);
      await refreshUnreadCount();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load notifications.", "error");
    } finally {
      setLoading(false);
    }
  }, [authMode, refreshUnreadCount, showToast]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const saveEmailPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingPrefs(true);
    try {
      await healthcareService.updateProfile(authMode, {
        full_name: user.full_name,
        phone: user.phone,
        whatsapp_number: user.whatsapp_number || "",
        whatsapp_notifications_enabled: Boolean(user.whatsapp_notifications_enabled),
        email_notifications_enabled: emailEnabled,
        preferred_language: user.preferred_language,
      });
      await refreshProfile();
      showToast("Email notification preferences saved.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save email settings.", "error");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    try {
      const res = await healthcareService.testEmail(authMode);
      showToast(res.detail, res.email_status === "sent" ? "success" : "info");
      await loadNotifications();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not send test email.", "error");
    } finally {
      setTestingEmail(false);
    }
  };

  const handleResendEmail = async (id: string) => {
    try {
      const res = await healthcareService.resendNotificationEmail(authMode, id);
      showToast(res.detail, res.email_status === "sent" ? "success" : "info");
      await loadNotifications();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Retry failed.", "error");
    }
  };

  const markRead = async (id: string) => {
    try {
      const updated = await healthcareService.markNotificationRead(authMode, id);
      setNotifications((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      await refreshUnreadCount();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to mark read.", "error");
    }
  };

  const markAllRead = async () => {
    try {
      await healthcareService.markAllNotificationsRead(authMode);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      await refreshUnreadCount();
      showToast("All notifications marked as read.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update notifications.", "error");
    }
  };

  const remove = async (id: string) => {
    try {
      await healthcareService.deleteNotification(authMode, id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      await refreshUnreadCount();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete notification.", "error");
    }
  };

  const unread = notifications.filter((n) => !n.is_read).length;
  const emailApiConfigured = Boolean(backendHealth?.capabilities?.email_notifications);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Notifications & Email Alerts</h1>
          <p className="page-subtitle">
            Automatic alerts to your logged-in email ({user?.email}) for medication reminders, AI
            replies, appointments, and documents ({unread} unread).
          </p>
        </div>
        {notifications.length > 0 && (
          <button type="button" className="btn btn-secondary" onClick={markAllRead}>
            <CheckCheck size={16} /> Mark All Read
          </button>
        )}
      </div>

      {/* Logged-in Email Notification Setup */}
      <section className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ flexWrap: "wrap" }}>
          <h2 className="card-title">
            <Mail size={18} color="var(--medical-blue)" /> Logged-in Email Delivery ({user?.email})
          </h2>
          <span className={`badge ${emailApiConfigured ? "badge-success" : "badge-warning"}`}>
            {emailApiConfigured
              ? `Auto-Delivery Active (${backendHealth?.capabilities?.email_provider})`
              : "SMTP Credentials Required in backend/.env"}
          </span>
        </div>

        <form
          onSubmit={saveEmailPrefs}
          style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}
        >
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: "0.88rem",
              fontWeight: 600,
              color: "var(--navy)",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={emailEnabled}
              onChange={(e) => setEmailEnabled(e.target.checked)}
            />
            Automatically email all medication reminders & AI notifications to{" "}
            <strong>{user?.email}</strong>
          </label>

          <button type="submit" className="btn btn-primary" disabled={savingPrefs}>
            {savingPrefs ? "Saving..." : "Save Preference"}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={testingEmail}
            onClick={handleTestEmail}
          >
            <Send size={15} /> {testingEmail ? "Sending..." : "Send Test Email"}
          </button>
        </form>

        {!emailApiConfigured && (
          <div className="alert alert-info" style={{ marginTop: 12 }}>
            <span>
              <strong>Enable automatic Gmail delivery in 1 minute:</strong>
              <br />
              1. Go to <strong>Google Account → Security → 2-Step Verification → App passwords</strong>{" "}
              and generate a 16-character App Password.
              <br />
              2. Add <code>SMTP_USER=your_gmail@gmail.com</code> and{" "}
              <code>SMTP_PASSWORD=your_16_char_app_password</code> to <code>backend/.env</code> and
              restart the backend.
            </span>
          </div>
        )}
      </section>

      {loading ? (
        <LoadingState label="Loading notifications..." />
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Bell size={28} />}
          title="All caught up"
          description="Medication reminders, AI assistant alerts, document review alerts, and appointment notifications will appear here."
        />
      ) : (
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {notifications.map((n) => (
            <div
              key={n.id}
              style={{
                padding: 14,
                borderRadius: 12,
                border: "1px solid var(--border)",
                background: n.is_read ? "rgba(255, 255, 255, 0.58)" : "rgba(224, 242, 254, 0.72)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ flex: "1 1 320px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ color: "var(--navy)" }}>{n.title}</strong>
                  {!n.is_read && <span className="badge badge-info">Unread</span>}
                  {n.email_status === "sent" && (
                    <span className="badge badge-success">Email Sent</span>
                  )}
                  {n.email_status === "not_configured" && (
                    <span className="badge badge-warning">Email SMTP Not Configured</span>
                  )}
                  {n.email_status === "failed" && (
                    <span className="badge badge-error">Email Failed</span>
                  )}
                  {n.whatsapp_status === "sent" && (
                    <span className="badge badge-success">WhatsApp Sent</span>
                  )}
                </div>
                <div
                  style={{
                    fontSize: "0.88rem",
                    color: "var(--text-secondary)",
                    marginTop: 4,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {n.message}
                </div>
                {n.email_error && (
                  <div style={{ fontSize: "0.76rem", color: "var(--warning)", marginTop: 4 }}>
                    {n.email_error}
                  </div>
                )}
                <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: 4 }}>
                  {new Date(n.created_at).toLocaleString()}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <a
                  href={buildMailtoLink(user?.email || "", n.title, n.message)}
                  className="btn btn-secondary btn-sm"
                >
                  <ExternalLink size={13} /> Open Mail
                </a>
                {emailApiConfigured && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleResendEmail(n.id)}
                  >
                    <RefreshCw size={13} /> Resend Email
                  </button>
                )}
                {!n.is_read && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => markRead(n.id)}
                  >
                    <CheckCircle2 size={14} /> Mark Read
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => remove(n.id)}
                  aria-label="Delete notification"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
