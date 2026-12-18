import React, { useCallback, useEffect, useState } from "react";
import { Activity, ArrowUpDown, Edit3, Plus, Trash2 } from "lucide-react";
import { ConfirmModal, EmptyState, LoadingState } from "../components/common/CommonUI";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { healthcareService } from "../services/healthcare";
import { HealthEvent } from "../types";

export const HealthTimeline: React.FC = () => {
  const { authMode } = useAuth();
  const { showToast } = useToast();

  const [events, setEvents] = useState<HealthEvent[]>([]);
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [eventType, setEventType] = useState("Consultation");
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HealthEvent | null>(null);

  const loadTimeline = useCallback(async () => {
    setLoading(true);
    try {
      const list = await healthcareService.listTimeline(authMode, order);
      setEvents(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load timeline.", "error");
    } finally {
      setLoading(false);
    }
  }, [authMode, order, showToast]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setEventDate(new Date().toISOString().slice(0, 10));
    setEventType("Consultation");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !eventDate) {
      showToast("Event title and date are required.", "error");
      return;
    }
    setSubmitting(true);
    try {
      if (editingId) {
        await healthcareService.updateTimeline(authMode, editingId, {
          event_title: title.trim(),
          description: description.trim(),
          event_date: eventDate,
          event_type: eventType,
        });
        showToast("Health event updated.", "success");
      } else {
        await healthcareService.createTimeline(authMode, {
          event_title: title.trim(),
          description: description.trim(),
          event_date: eventDate,
          event_type: eventType,
        });
        showToast("Health event added to timeline.", "success");
      }
      resetForm();
      await loadTimeline();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save event.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await healthcareService.deleteTimeline(authMode, deleteTarget.id);
      setEvents((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      showToast("Timeline event deleted.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Delete failed.", "error");
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Health Timeline</h1>
          <p className="page-subtitle">
            Chronological log of your verified reports, consultations, and health checkups.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
        >
          <ArrowUpDown size={16} />{" "}
          {order === "desc" ? "Showing Newest First" : "Showing Oldest First"}
        </button>
      </div>

      <div className="grid-2" style={{ alignItems: "start" }}>
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Plus size={18} color="var(--medical-blue)" />{" "}
              {editingId ? "Edit Health Event" : "Record Health Event"}
            </h2>
          </div>
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="tl-title">
                Event Title
              </label>
              <input
                id="tl-title"
                className="form-input"
                placeholder="e.g. Annual Blood Checkup Completed"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="tl-date">
                  Event Date
                </label>
                <input
                  id="tl-date"
                  type="date"
                  className="form-input"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="tl-type">
                  Event Type
                </label>
                <select
                  id="tl-type"
                  className="form-select"
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value)}
                >
                  <option value="Consultation">Doctor Consultation</option>
                  <option value="Lab Report">Lab Report</option>
                  <option value="Checkup">Health Checkup</option>
                  <option value="Vaccination">Vaccination</option>
                  <option value="General">General</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="tl-desc">
                Event Description
              </label>
              <textarea
                id="tl-desc"
                className="form-textarea"
                placeholder="Key details recorded during this event"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Saving..." : editingId ? "Update Event" : "Add Event"}
              </button>
              {editingId && (
                <button type="button" className="btn btn-secondary" onClick={resetForm}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Activity size={18} color="var(--medical-blue)" /> Recorded Events ({events.length})
            </h2>
          </div>
          {loading ? (
            <LoadingState label="Loading health timeline..." />
          ) : events.length === 0 ? (
            <EmptyState
              icon={<Activity size={28} />}
              title="No health events recorded"
              description="Add your first medical milestone on the left."
            />
          ) : (
            <div className="timeline-list">
              {events.map((ev) => (
                <div key={ev.id} className="timeline-item">
                  <div className="timeline-dot" />
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ color: "var(--navy)" }}>{ev.event_title}</strong>
                    <div style={{ display: "flex", gap: 6 }}>
                      <span className="badge badge-info">{ev.event_type}</span>
                      <span className="badge badge-muted">{ev.event_date}</span>
                    </div>
                  </div>
                  {ev.description && (
                    <p style={{ margin: "6px 0 0", fontSize: "0.88rem", color: "var(--text-secondary)" }}>
                      {ev.description}
                    </p>
                  )}
                  <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setEditingId(ev.id);
                        setTitle(ev.event_title);
                        setDescription(ev.description);
                        setEventDate(ev.event_date);
                        setEventType(ev.event_type);
                      }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setDeleteTarget(ev)}
                    >
                      <Trash2 size={13} /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Health Event"
        message={`Delete timeline event '${deleteTarget?.event_title}'?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
