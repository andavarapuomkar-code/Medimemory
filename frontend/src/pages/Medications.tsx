import React, { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2, PauseCircle, Pill, Plus, Send, Trash2 } from "lucide-react";
import { ConfirmModal, EmptyState, LoadingState } from "../components/common/CommonUI";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { healthcareService } from "../services/healthcare";
import { Medication } from "../types";

export const Medications: React.FC = () => {
  const { authMode, refreshUnreadCount } = useAuth();
  const { showToast } = useToast();

  const [medications, setMedications] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);

  const [medName, setMedName] = useState("");
  const [dosage, setDosage] = useState("");
  const [frequency, setFrequency] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Reminder modal state
  const [reminderTarget, setReminderTarget] = useState<Medication | null>(null);
  const [remTime, setRemTime] = useState("08:30");
  const [remSchedule, setRemSchedule] = useState<"daily" | "weekdays" | "weekly" | "custom">("daily");
  const [deleteTarget, setDeleteTarget] = useState<Medication | null>(null);

  const loadMedications = useCallback(async () => {
    setLoading(true);
    try {
      const list = await healthcareService.listMedications(authMode);
      setMedications(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load medications.", "error");
    } finally {
      setLoading(false);
    }
  }, [authMode, showToast]);

  useEffect(() => {
    loadMedications();
  }, [loadMedications]);

  const handleAddMedication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medName.trim() || !dosage.trim() || !frequency.trim()) {
      showToast("Medication name, dosage, and frequency are required.", "error");
      return;
    }
    setSubmitting(true);
    try {
      const created = await healthcareService.createMedication(authMode, {
        medication_name: medName.trim(),
        dosage: dosage.trim(),
        frequency: frequency.trim(),
        notes: notes.trim(),
      });
      setMedications((prev) => [created, ...prev]);
      setMedName("");
      setDosage("");
      setFrequency("");
      setNotes("");
      showToast("Medication added.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add medication.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (med: Medication) => {
    const nextStatus = med.status === "Active" ? "Discontinued" : "Active";
    try {
      const updated = await healthcareService.updateMedication(authMode, med.id, {
        status: nextStatus,
      });
      setMedications((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      await refreshUnreadCount();
      showToast(`Medication marked ${nextStatus}.`, "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update status.", "error");
    }
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTarget) return;
    try {
      const created = await healthcareService.createReminder(authMode, {
        medication_id: reminderTarget.id,
        reminder_time: remTime,
        schedule: remSchedule,
        timezone_offset_minutes: -new Date().getTimezoneOffset(),
        enabled: true,
      });
      await refreshUnreadCount();
      if (created.last_notification_status.includes("Email sent")) {
        showToast("Reminder scheduled and emailed to your logged-in address!", "success");
      } else {
        showToast("Reminder scheduled (in-app & email alerts at your local time).", "success");
      }
      setReminderTarget(null);
      await loadMedications();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to create reminder.", "error");
    }
  };

  const toggleReminder = async (remId: string, enabled: boolean) => {
    try {
      await healthcareService.updateReminder(authMode, remId, {
        enabled: !enabled,
        timezone_offset_minutes: -new Date().getTimezoneOffset(),
      });
      await loadMedications();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update reminder.", "error");
    }
  };

  const handleTriggerReminder = async (remId: string) => {
    try {
      const updated = await healthcareService.triggerReminder(authMode, remId);
      await refreshUnreadCount();
      await loadMedications();
      showToast(
        updated.last_notification_status.includes("Email sent")
          ? "Reminder notification sent to your email and inbox!"
          : `Reminder triggered: ${updated.last_notification_status}`,
        updated.last_notification_status.includes("Email sent") ? "success" : "info"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not send reminder.", "error");
    }
  };

  const handleDeleteReminder = async (remId: string) => {
    try {
      await healthcareService.deleteReminder(authMode, remId);
      await loadMedications();
      showToast("Reminder removed.", "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to remove reminder.", "error");
    }
  };

  const handleDeleteMed = async () => {
    if (!deleteTarget) return;
    try {
      await healthcareService.deleteMedication(authMode, deleteTarget.id);
      setMedications((prev) => prev.filter((m) => m.id !== deleteTarget.id));
      showToast("Medication deleted.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete medication.", "error");
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Medications & Reminders</h1>
          <p className="page-subtitle">
            Track user-entered prescriptions and APScheduler in-app reminder schedules.
          </p>
        </div>
      </div>

      <div className="alert alert-info" style={{ marginBottom: 18 }}>
        <BellRing size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          MediMemory never recommends medication dosages or schedules. Reminders deliver in-app
          notifications (external push/SMS delivery requires additional configuration).
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: "start" }}>
        {/* Add Medication Form */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Plus size={18} color="var(--medical-blue)" /> Add Medication
            </h2>
          </div>
          <form onSubmit={handleAddMedication}>
            <div className="form-group">
              <label className="form-label" htmlFor="med-name">
                Medication Name
              </label>
              <input
                id="med-name"
                className="form-input"
                placeholder="e.g. Metformin"
                value={medName}
                onChange={(e) => setMedName(e.target.value)}
              />
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="med-dosage">
                  Recorded Dosage
                </label>
                <input
                  id="med-dosage"
                  className="form-input"
                  placeholder="e.g. 500 mg"
                  value={dosage}
                  onChange={(e) => setDosage(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="med-freq">
                  Frequency
                </label>
                <input
                  id="med-freq"
                  className="form-input"
                  placeholder="e.g. Twice daily"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="med-notes">
                Optional Notes
              </label>
              <textarea
                id="med-notes"
                className="form-textarea"
                style={{ minHeight: 72 }}
                placeholder="Prescribing doctor or meal instructions"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Plus size={16} /> {submitting ? "Saving..." : "Save Medication"}
            </button>
          </form>
        </section>

        {/* Medication List */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Pill size={18} color="var(--medical-blue)" /> Recorded Medications ({medications.length})
            </h2>
          </div>
          {loading ? (
            <LoadingState label="Loading medications..." />
          ) : medications.length === 0 ? (
            <EmptyState
              icon={<Pill size={28} />}
              title="No medications added"
              description="Add your current medications on the left to manage reminders."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {medications.map((med) => (
                <div
                  key={med.id}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    padding: 14,
                    background: "var(--bg-muted)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, color: "var(--navy)", fontSize: "1rem" }}>
                        {med.medication_name}
                      </div>
                      <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                        {med.dosage} • {med.frequency}
                      </div>
                      {med.notes && (
                        <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: 3 }}>
                          {med.notes}
                        </div>
                      )}
                    </div>
                    <span
                      className={`badge ${
                        med.status === "Active" ? "badge-success" : "badge-muted"
                      }`}
                    >
                      {med.status}
                    </span>
                  </div>

                  {/* Reminders for this medication */}
                  {med.reminders.length > 0 && (
                    <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                      {med.reminders.map((rem) => (
                        <div
                          key={rem.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            background: "rgba(255, 255, 255, 0.72)",
                            padding: "8px 12px",
                            borderRadius: 8,
                            border: "1px solid var(--border)",
                            fontSize: "0.82rem",
                          }}
                        >
                          <span>
                            <strong>{rem.reminder_time}</strong> ({rem.schedule}) •{" "}
                            {rem.last_notification_status}
                          </span>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handleTriggerReminder(rem.id)}
                              title="Send reminder email & notification now"
                            >
                              <Send size={13} /> Send Now
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => toggleReminder(rem.id, rem.enabled)}
                            >
                              {rem.enabled ? "Disable" : "Enable"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteReminder(rem.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setReminderTarget(med)}
                      disabled={med.status !== "Active"}
                    >
                      <BellRing size={14} /> Set Reminder
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => toggleStatus(med)}
                    >
                      {med.status === "Active" ? (
                        <>
                          <PauseCircle size={14} /> Mark Discontinued
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={14} /> Reactivate
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setDeleteTarget(med)}
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {reminderTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-box" style={{ maxWidth: 420 }}>
            <h3 style={{ marginTop: 0, color: "var(--navy)" }}>
              Set Reminder for {reminderTarget.medication_name}
            </h3>
            <form onSubmit={handleAddReminder}>
              <div className="form-group">
                <label className="form-label">Reminder Time (24h)</label>
                <input
                  type="time"
                  className="form-input"
                  value={remTime}
                  onChange={(e) => setRemTime(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Schedule</label>
                <select
                  className="form-select"
                  value={remSchedule}
                  onChange={(e) =>
                    setRemSchedule(e.target.value as "daily" | "weekdays" | "weekly" | "custom")
                  }
                >
                  <option value="daily">Daily</option>
                  <option value="weekdays">Weekdays (Mon–Fri)</option>
                  <option value="weekly">Weekly (Mondays)</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReminderTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Reminder
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Medication"
        message={`Delete '${deleteTarget?.medication_name}' and all its reminders?`}
        onConfirm={handleDeleteMed}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
