import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  HeartPulse,
  Pill,
  Plus,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { EmptyState, LoadingState } from "../components/common/CommonUI";
import { useAuth } from "../contexts/AuthContext";
import { healthcareService } from "../services/healthcare";
import { DashboardData } from "../types";

export const Dashboard: React.FC = () => {
  const { authMode, user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await healthcareService.getDashboard(authMode);
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load dashboard.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authMode]);

  if (loading) return <LoadingState label="Loading your health dashboard..." />;
  if (error) {
    return (
      <div className="alert alert-error">
        <span>{error}</span>
      </div>
    );
  }
  if (!data) return null;

  const statCards = [
    {
      label: "Total Medical Documents",
      value: data.stats.total_documents,
      icon: FileText,
      bg: "#dbeafe",
      color: "#1d4ed8",
      to: "/documents",
    },
    {
      label: "Active Medications",
      value: data.stats.active_medications,
      icon: Pill,
      bg: "#dcfce7",
      color: "#15803d",
      to: "/medications",
    },
    {
      label: "Upcoming Appointments",
      value: data.stats.upcoming_appointments,
      icon: Calendar,
      bg: "#fef3c7",
      color: "#b45309",
      to: "/appointments",
    },
    {
      label: "Family Profiles",
      value: data.stats.family_profiles,
      icon: Users,
      bg: "#e0f2fe",
      color: "#0284c7",
      to: "/family",
    },
  ];

  return (
    <div>
      <div className="hero-glass-banner">
        <div>
          <h1 className="page-title">Welcome back, {data.user.full_name || user?.full_name}</h1>
          <p className="page-subtitle">
            Your personal health information, organized in one place.
          </p>
        </div>
        {authMode !== "supabase" && (
          <span className="badge badge-info">
            Demo data labeled • {data.stats.verified_documents} verified doc(s)
          </span>
        )}
      </div>

      {/* Quick Actions */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ marginBottom: 12 }}>
          <h2 className="card-title">Quick Actions</h2>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate("/documents")}
          >
            <Upload size={16} /> Upload Medical Document
          </button>
          <button
            type="button"
            className="btn btn-navy"
            onClick={() => navigate("/ai-assistant")}
          >
            <Bot size={16} /> Ask AI Assistant
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate("/medications")}
          >
            <Plus size={16} /> Add Medication
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate("/appointments")}
          >
            <Calendar size={16} /> Schedule Appointment
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate("/family")}
          >
            <UserPlus size={16} /> Add Family Member
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate("/emergency-card")}
          >
            <HeartPulse size={16} /> View Emergency Card
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid-4" style={{ marginBottom: 22 }}>
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              className="stat-card"
              onClick={() => navigate(card.to)}
            >
              <div className="stat-icon" style={{ background: card.bg, color: card.color }}>
                <Icon size={22} />
              </div>
              <div>
                <div className="stat-value">{card.value}</div>
                <div className="stat-label">{card.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Content Grid */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        {/* Recent Medical Documents */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <FileText size={18} color="var(--medical-blue)" /> Recent Medical Documents
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate("/documents")}
            >
              View All
            </button>
          </div>
          {data.recent_documents.length === 0 ? (
            <EmptyState
              title="No documents yet"
              description="Upload a PDF, PNG, or JPEG report to extract and verify text."
              action={
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => navigate("/documents")}
                >
                  Upload Document
                </button>
              }
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_documents.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: "var(--navy)" }}>
                          {doc.document_name}
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                          {doc.document_date || new Date(doc.upload_timestamp).toLocaleDateString()}
                        </div>
                      </td>
                      <td>{doc.category}</td>
                      <td>
                        <span
                          className={`badge ${
                            doc.verification_status === "Verified"
                              ? "badge-success"
                              : "badge-warning"
                          }`}
                        >
                          {doc.verification_status === "Verified" ? (
                            <CheckCircle2 size={12} />
                          ) : (
                            <Clock size={12} />
                          )}
                          {doc.verification_status}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => navigate(`/documents?doc=${doc.id}`)}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Upcoming Appointments */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Calendar size={18} color="var(--medical-blue)" /> Upcoming Appointments
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate("/appointments")}
            >
              Manage
            </button>
          </div>
          {data.upcoming_appointments.length === 0 ? (
            <EmptyState
              title="No upcoming visits"
              description="Schedule your next doctor consultation to track visit dates and reasons."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {data.upcoming_appointments.map((appt) => (
                <div
                  key={appt.id}
                  style={{
                    padding: 12,
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    background: "var(--bg-muted)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <strong style={{ color: "var(--navy)" }}>{appt.doctor_name}</strong>
                    <span className="badge badge-info">
                      {appt.appointment_date} • {appt.appointment_time}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.86rem", color: "var(--text-secondary)", marginTop: 4 }}>
                    {appt.reason}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="grid-2">
        {/* Medication Overview */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Pill size={18} color="var(--medical-blue)" /> Medication Overview
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate("/medications")}
            >
              Manage
            </button>
          </div>
          {data.medications_overview.length === 0 ? (
            <EmptyState
              title="No medications recorded"
              description="Record your current prescriptions and configure reminder times."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Medication</th>
                    <th>Dosage</th>
                    <th>Frequency</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.medications_overview.map((med) => (
                    <tr key={med.id}>
                      <td style={{ fontWeight: 600, color: "var(--navy)" }}>
                        {med.medication_name}
                      </td>
                      <td>{med.dosage}</td>
                      <td>{med.frequency}</td>
                      <td>
                        <span
                          className={`badge ${
                            med.status === "Active" ? "badge-success" : "badge-muted"
                          }`}
                        >
                          {med.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Health Timeline */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Activity size={18} color="var(--medical-blue)" /> Recent Health Timeline
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate("/timeline")}
            >
              Full Timeline
            </button>
          </div>
          {data.recent_timeline.length === 0 ? (
            <EmptyState
              title="No health events recorded"
              description="Log checkups, lab tests, or medical milestones chronologically."
            />
          ) : (
            <div className="timeline-list">
              {data.recent_timeline.map((ev) => (
                <div key={ev.id} className="timeline-item" style={{ padding: 12 }}>
                  <div className="timeline-dot" />
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <strong style={{ fontSize: "0.9rem", color: "var(--navy)" }}>
                      {ev.event_title}
                    </strong>
                    <span className="badge badge-muted">{ev.event_date}</span>
                  </div>
                  {ev.description && (
                    <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                      {ev.description}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
