import React, { useCallback, useEffect, useState } from "react";
import { Calendar, Clock, Edit3, Plus, Trash2 } from "lucide-react";
import { ConfirmModal, EmptyState, LoadingState } from "../components/common/CommonUI";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { healthcareService } from "../services/healthcare";
import { Appointment } from "../types";

export const Appointments: React.FC = () => {
  const { authMode, refreshUnreadCount } = useAuth();
  const { showToast } = useToast();

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [doctorName, setDoctorName] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState("10:00");
  const [reason, setReason] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Appointment | null>(null);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    try {
      const list = await healthcareService.listAppointments(authMode);
      setAppointments(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load appointments.", "error");
    } finally {
      setLoading(false);
    }
  }, [authMode, showToast]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  const resetForm = () => {
    setEditingId(null);
    setDoctorName("");
    setDate(new Date().toISOString().slice(0, 10));
    setTime("10:00");
    setReason("");
    setLocation("");
    setNotes("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctorName.trim() || !date || !time || !reason.trim()) {
      showToast("Doctor name, date, time, and reason are required.", "error");
      return;
    }
    setSubmitting(true);
    try {
      if (editingId) {
        const updated = await healthcareService.updateAppointment(authMode, editingId, {
          doctor_name: doctorName.trim(),
          appointment_date: date,
          appointment_time: time,
          reason: reason.trim(),
          location: location.trim(),
          notes: notes.trim(),
        });
        setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        showToast("Appointment updated.", "success");
      } else {
        const created = await healthcareService.createAppointment(authMode, {
          doctor_name: doctorName.trim(),
          appointment_date: date,
          appointment_time: time,
          reason: reason.trim(),
          location: location.trim(),
          notes: notes.trim(),
        });
        setAppointments((prev) => [created, ...prev]);
        await refreshUnreadCount();
        showToast("Appointment scheduled.", "success");
      }
      resetForm();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save appointment.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (appt: Appointment) => {
    setEditingId(appt.id);
    setDoctorName(appt.doctor_name);
    setDate(appt.appointment_date);
    setTime(appt.appointment_time);
    setReason(appt.reason);
    setLocation(appt.location);
    setNotes(appt.notes);
  };

  const markStatus = async (appt: Appointment, status: "Upcoming" | "Completed" | "Cancelled") => {
    try {
      const updated = await healthcareService.updateAppointment(authMode, appt.id, { status });
      setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      showToast(`Appointment marked ${status}.`, "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Update failed.", "error");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await healthcareService.deleteAppointment(authMode, deleteTarget.id);
      setAppointments((prev) => prev.filter((a) => a.id !== deleteTarget.id));
      showToast("Appointment deleted.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Delete failed.", "error");
    } finally {
      setDeleteTarget(null);
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  const upcoming = appointments.filter(
    (a) => a.status === "Upcoming" && a.appointment_date >= today
  );
  const previous = appointments.filter(
    (a) => a.status !== "Upcoming" || a.appointment_date < today
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Doctor Appointments</h1>
          <p className="page-subtitle">
            Schedule and track upcoming consultations and past visits ({Intl.DateTimeFormat().resolvedOptions().timeZone}).
          </p>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: "start" }}>
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Plus size={18} color="var(--medical-blue)" />{" "}
              {editingId ? "Edit Appointment" : "Schedule Appointment"}
            </h2>
          </div>
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="appt-doc">
                Doctor Name
              </label>
              <input
                id="appt-doc"
                className="form-input"
                placeholder="e.g. Dr. Kavita Rao"
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
              />
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="appt-date">
                  Date
                </label>
                <input
                  id="appt-date"
                  type="date"
                  className="form-input"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="appt-time">
                  Time
                </label>
                <input
                  id="appt-time"
                  type="time"
                  className="form-input"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="appt-reason">
                Appointment Reason
              </label>
              <input
                id="appt-reason"
                className="form-input"
                placeholder="e.g. Annual blood report follow-up"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="appt-loc">
                Clinic / Hospital (Optional)
              </label>
              <input
                id="appt-loc"
                className="form-input"
                placeholder="Clinic name"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Saving..." : editingId ? "Update Appointment" : "Save Appointment"}
              </button>
              {editingId && (
                <button type="button" className="btn btn-secondary" onClick={resetForm}>
                  Cancel Edit
                </button>
              )}
            </div>
          </form>
        </section>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Calendar size={18} color="var(--medical-blue)" /> Upcoming Visits ({upcoming.length})
              </h2>
            </div>
            {loading ? (
              <LoadingState label="Loading appointments..." />
            ) : upcoming.length === 0 ? (
              <EmptyState
                title="No upcoming appointments"
                description="Schedule a visit on the left to track upcoming consultations."
              />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {upcoming.map((appt) => (
                  <div
                    key={appt.id}
                    style={{
                      padding: 14,
                      border: "1px solid var(--border)",
                      borderRadius: 12,
                      background: "var(--bg-muted)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <strong style={{ color: "var(--navy)" }}>{appt.doctor_name}</strong>
                      <span className="badge badge-info">
                        <Clock size={12} /> {appt.appointment_date} • {appt.appointment_time}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.87rem", color: "var(--text-secondary)", marginTop: 4 }}>
                      {appt.reason} {appt.location ? `• ${appt.location}` : ""}
                    </div>
                    <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => startEdit(appt)}
                      >
                        <Edit3 size={13} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => markStatus(appt, "Completed")}
                      >
                        Mark Completed
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => setDeleteTarget(appt)}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Previous / Closed Visits ({previous.length})</h2>
            </div>
            {previous.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
                No previous visits recorded yet.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {previous.map((appt) => (
                  <div
                    key={appt.id}
                    style={{
                      padding: 12,
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <div>
                      <strong style={{ color: "var(--navy)" }}>{appt.doctor_name}</strong>
                      <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                        {appt.appointment_date} at {appt.appointment_time} — {appt.reason}
                      </div>
                    </div>
                    <span className="badge badge-muted">{appt.status}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Appointment"
        message={`Remove appointment with ${deleteTarget?.doctor_name} on ${deleteTarget?.appointment_date}?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
