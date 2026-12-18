import React from "react";
import { AlertTriangle, Loader2 } from "lucide-react";

export const LoadingState: React.FC<{ label?: string }> = ({ label = "Loading..." }) => (
  <div
    className="card"
    style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      padding: 40,
      color: "var(--text-secondary)",
    }}
  >
    <Loader2 size={20} className="spin-icon" style={{ animation: "spin 1s linear infinite" }} />
    <span>{label}</span>
    <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
  </div>
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div
    className="card"
    style={{ textAlign: "center", padding: "36px 20px", color: "var(--text-secondary)" }}
  >
    {icon && (
      <div style={{ display: "inline-flex", marginBottom: 10, color: "var(--medical-blue)" }}>
        {icon}
      </div>
    )}
    <h3 style={{ margin: "0 0 6px", color: "var(--navy)", fontSize: "1.05rem" }}>{title}</h3>
    <p style={{ margin: "0 auto 16px", maxWidth: 420, fontSize: "0.9rem" }}>{description}</p>
    {action}
  </div>
);

export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}> = ({ open, title, message, confirmLabel = "Delete", onConfirm, onCancel, busy }) => {
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box" style={{ maxWidth: 420 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
          <AlertTriangle size={22} color="var(--error)" />
          <h3 style={{ margin: 0, color: "var(--navy)" }}>{title}</h3>
        </div>
        <p style={{ margin: "0 0 20px", color: "var(--text-secondary)", fontSize: "0.92rem" }}>
          {message}
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" onClick={onConfirm} disabled={busy}>
            {busy ? "Working..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
