import React, { useCallback, useEffect, useState } from "react";
import { Edit3, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { ConfirmModal, EmptyState, LoadingState } from "../components/common/CommonUI";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { healthcareService } from "../services/healthcare";
import { FamilyProfile } from "../types";

export const FamilyProfiles: React.FC = () => {
  const { authMode } = useAuth();
  const { showToast } = useToast();

  const [profiles, setProfiles] = useState<FamilyProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewProfile, setViewProfile] = useState<FamilyProfile | null>(null);

  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState("Spouse");
  const [dob, setDob] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<FamilyProfile | null>(null);

  const loadFamily = useCallback(async () => {
    setLoading(true);
    try {
      const list = await healthcareService.listFamily(authMode);
      setProfiles(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load family profiles.", "error");
    } finally {
      setLoading(false);
    }
  }, [authMode, showToast]);

  useEffect(() => {
    loadFamily();
  }, [loadFamily]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setRelationship("Spouse");
    setDob("");
    setNotes("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !relationship.trim()) {
      showToast("Family member name and relationship are required.", "error");
      return;
    }
    setSubmitting(true);
    try {
      if (editingId) {
        const updated = await healthcareService.updateFamily(authMode, editingId, {
          name: name.trim(),
          relationship: relationship.trim(),
          date_of_birth: dob,
          notes: notes.trim(),
        });
        setProfiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
        showToast("Family profile updated.", "success");
      } else {
        const created = await healthcareService.createFamily(authMode, {
          name: name.trim(),
          relationship: relationship.trim(),
          date_of_birth: dob,
          notes: notes.trim(),
        });
        setProfiles((prev) => [created, ...prev]);
        showToast("Family member added.", "success");
      }
      resetForm();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save family profile.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await healthcareService.deleteFamily(authMode, deleteTarget.id);
      setProfiles((prev) => prev.filter((f) => f.id !== deleteTarget.id));
      if (viewProfile?.id === deleteTarget.id) setViewProfile(null);
      showToast("Family profile removed.", "success");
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
          <h1 className="page-title">Family Health Profiles</h1>
          <p className="page-subtitle">
            Maintain owner-scoped family member profiles for quick reference.
          </p>
        </div>
      </div>

      <div className="alert alert-info" style={{ marginBottom: 18 }}>
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Privacy Boundary:</strong> All family profiles are strictly owned by your
          account. Adding a family profile never grants automatic access to another user&apos;s
          private medical records.
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: "start" }}>
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Plus size={18} color="var(--medical-blue)" />{" "}
              {editingId ? "Edit Family Profile" : "Add Family Member"}
            </h2>
          </div>
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="fam-name">
                Family Member Name
              </label>
              <input
                id="fam-name"
                className="form-input"
                placeholder="e.g. Ananya Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="fam-rel">
                  Relationship
                </label>
                <select
                  id="fam-rel"
                  className="form-select"
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                >
                  <option value="Spouse">Spouse</option>
                  <option value="Parent">Parent</option>
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                  <option value="Child">Child</option>
                  <option value="Sibling">Sibling</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="fam-dob">
                  Date of Birth (Optional)
                </label>
                <input
                  id="fam-dob"
                  type="date"
                  className="form-input"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="fam-notes">
                Notes (Optional)
              </label>
              <textarea
                id="fam-notes"
                className="form-textarea"
                style={{ minHeight: 72 }}
                placeholder="Emergency contact or general care notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Saving..." : editingId ? "Update Profile" : "Save Family Profile"}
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
              <Users size={18} color="var(--medical-blue)" /> Saved Profiles ({profiles.length})
            </h2>
          </div>
          {loading ? (
            <LoadingState label="Loading family profiles..." />
          ) : profiles.length === 0 ? (
            <EmptyState
              icon={<Users size={28} />}
              title="No family profiles yet"
              description="Add a family member profile using the form on the left."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {profiles.map((fp) => (
                <div
                  key={fp.id}
                  style={{
                    padding: 14,
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    background: "var(--bg-muted)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <div>
                      <strong style={{ color: "var(--navy)" }}>{fp.name}</strong>
                      <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                        {fp.relationship} • Added{" "}
                        {new Date(fp.created_at).toLocaleDateString()}
                      </div>
                    </div>
                    <span className="badge badge-info">{fp.relationship}</span>
                  </div>
                  <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setViewProfile(fp)}
                    >
                      View
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setEditingId(fp.id);
                        setName(fp.name);
                        setRelationship(fp.relationship);
                        setDob(fp.date_of_birth);
                        setNotes(fp.notes);
                      }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setDeleteTarget(fp)}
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

      {viewProfile && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-box" style={{ maxWidth: 440 }}>
            <h3 style={{ marginTop: 0, color: "var(--navy)" }}>{viewProfile.name}</h3>
            <p style={{ margin: "6px 0", fontSize: "0.9rem" }}>
              <strong>Relationship:</strong> {viewProfile.relationship}
            </p>
            <p style={{ margin: "6px 0", fontSize: "0.9rem" }}>
              <strong>Date of Birth:</strong> {viewProfile.date_of_birth || "Not specified"}
            </p>
            <p style={{ margin: "6px 0", fontSize: "0.9rem" }}>
              <strong>Notes:</strong> {viewProfile.notes || "No notes recorded"}
            </p>
            <p style={{ margin: "6px 0 18px", fontSize: "0.82rem", color: "var(--text-muted)" }}>
              Created on {new Date(viewProfile.created_at).toLocaleString()}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setViewProfile(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Family Profile"
        message={`Remove family profile for '${deleteTarget?.name}'?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
