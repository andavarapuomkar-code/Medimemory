import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, HeartPulse, Lock, PhoneCall, Save, ShieldCheck } from "lucide-react";
import { LoadingState } from "../components/common/CommonUI";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { healthcareService } from "../services/healthcare";
import { EmergencyCard as EmergencyCardType } from "../types";

export const EmergencyCard: React.FC = () => {
  const { authMode, user } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [card, setCard] = useState<EmergencyCardType | null>(null);

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [bloodGroup, setBloodGroup] = useState("O+");
  const [allergies, setAllergies] = useState("");
  const [conditions, setConditions] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactRelation, setContactRelation] = useState("Spouse");

  const loadCard = useCallback(async () => {
    setLoading(true);
    try {
      const data = await healthcareService.getEmergencyCard(authMode);
      setCard(data);
      if (data) {
        setFullName(data.full_name);
        setBloodGroup(data.blood_group);
        setAllergies(data.allergies);
        setConditions(data.existing_conditions);
        setContactName(data.emergency_contact_name);
        setContactPhone(data.emergency_contact_phone);
        setContactRelation(data.emergency_contact_relationship);
      } else {
        setEditing(true);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load emergency card.", "error");
    } finally {
      setLoading(false);
    }
  }, [authMode, showToast]);

  useEffect(() => {
    loadCard();
  }, [loadCard]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !bloodGroup.trim() || !contactName.trim() || !contactPhone.trim()) {
      showToast("Full name, blood group, and emergency contact name & phone are required.", "error");
      return;
    }
    setSaving(true);
    try {
      const saved = await healthcareService.upsertEmergencyCard(authMode, {
        full_name: fullName.trim(),
        blood_group: bloodGroup.trim(),
        allergies: allergies.trim() || "None reported",
        existing_conditions: conditions.trim() || "None reported",
        emergency_contact_name: contactName.trim(),
        emergency_contact_phone: contactPhone.trim(),
        emergency_contact_relationship: contactRelation.trim() || "Family",
      });
      setCard(saved);
      setEditing(false);
      showToast("Emergency medical card saved securely.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save emergency card.", "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading emergency medical card..." />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Emergency Medical Card</h1>
          <p className="page-subtitle">
            Private, owner-authenticated critical health summary for emergency readiness.
          </p>
        </div>
        {card && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? "Cancel Editing" : "Edit Emergency Card"}
          </button>
        )}
      </div>

      <div className="alert alert-info" style={{ marginBottom: 18 }}>
        <Lock size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Privacy Notice:</strong> Your Emergency Medical Card is accessible only when you
          are signed in. MediMemory never exposes your medical information on public URLs.
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: "start" }}>
        {/* Visual Card */}
        <section className="emergency-card-visual">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <HeartPulse size={26} color="#38bdf8" />
              <div>
                <div style={{ fontSize: "0.75rem", letterSpacing: "0.08em", color: "#bae6fd" }}>
                  MEDIMEMORY EMERGENCY ID
                </div>
                <h2 style={{ margin: 0, fontSize: "1.25rem" }}>
                  {card?.full_name || fullName || "Not Configured"}
                </h2>
              </div>
            </div>
            <div
              style={{
                background: "#dc2626",
                color: "#ffffff",
                padding: "8px 14px",
                borderRadius: 12,
                fontWeight: 800,
                fontSize: "1.15rem",
              }}
            >
              {card?.blood_group || bloodGroup || "--"}
            </div>
          </div>

          <div
            style={{
              marginTop: 20,
              display: "grid",
              gap: 14,
              background: "rgba(255,255,255,0.08)",
              padding: 16,
              borderRadius: 12,
            }}
          >
            <div>
              <div style={{ fontSize: "0.74rem", color: "#bae6fd", fontWeight: 600 }}>
                <AlertTriangle size={13} /> KNOWN ALLERGIES
              </div>
              <div style={{ fontSize: "0.95rem", marginTop: 2 }}>
                {card?.allergies || "None reported"}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "0.74rem", color: "#bae6fd", fontWeight: 600 }}>
                EXISTING MEDICAL CONDITIONS
              </div>
              <div style={{ fontSize: "0.95rem", marginTop: 2 }}>
                {card?.existing_conditions || "None reported"}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "0.74rem", color: "#bae6fd", fontWeight: 600 }}>
                <PhoneCall size={13} /> EMERGENCY CONTACT
              </div>
              <div style={{ fontSize: "0.95rem", marginTop: 2 }}>
                {card?.emergency_contact_name || "Not set"}{" "}
                {card?.emergency_contact_relationship
                  ? `(${card.emergency_contact_relationship})`
                  : ""}{" "}
                • <strong>{card?.emergency_contact_phone || "No phone"}</strong>
              </div>
            </div>
          </div>

          <div
            style={{
              marginTop: 14,
              fontSize: "0.76rem",
              color: "#cbd5e1",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <ShieldCheck size={14} color="#38bdf8" />
            {card?.updated_at
              ? `Last updated ${new Date(card.updated_at).toLocaleString()}`
              : "Save the form to store your emergency card."}
          </div>
        </section>

        {/* Edit Form */}
        {editing && (
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Update Emergency Information</h2>
            </div>
            <form onSubmit={handleSave}>
              <div className="grid-2" style={{ gap: 10 }}>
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
                  <label className="form-label">Blood Group</label>
                  <select
                    className="form-select"
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                  >
                    {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Allergies</label>
                <textarea
                  className="form-textarea"
                  style={{ minHeight: 68 }}
                  value={allergies}
                  onChange={(e) => setAllergies(e.target.value)}
                  placeholder="e.g. Penicillin, Peanuts, or None reported"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Existing Medical Conditions</label>
                <textarea
                  className="form-textarea"
                  style={{ minHeight: 68 }}
                  value={conditions}
                  onChange={(e) => setConditions(e.target.value)}
                  placeholder="e.g. Mild asthma, Hypertension, or None reported"
                />
              </div>
              <div className="grid-3" style={{ gap: 10 }}>
                <div className="form-group">
                  <label className="form-label">Contact Name</label>
                  <input
                    className="form-input"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Contact Phone</label>
                  <input
                    className="form-input"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Relationship</label>
                  <input
                    className="form-input"
                    value={contactRelation}
                    onChange={(e) => setContactRelation(e.target.value)}
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={16} /> {saving ? "Saving..." : "Save Emergency Card"}
              </button>
            </form>
          </section>
        )}
      </div>
    </div>
  );
};
