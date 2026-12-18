import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail, PlayCircle, ShieldCheck, User } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";

export const Register: React.FC = () => {
  const { register, signInDemo, isSupabaseConfigured, supabaseConfigError } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    if (!fullName.trim() || !email.trim() || !password) {
      setError("All fields are required.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!acceptedTerms) {
      setError("Please acknowledge the terms and privacy notice to continue.");
      return;
    }

    setBusy(true);
    try {
      const res = await register(fullName.trim(), email.trim(), password);
      if (res.needsEmailConfirmation) {
        setSuccessMsg("Account created! Please check your email to confirm your Supabase account.");
      } else {
        showToast("Account created successfully!", "success");
        navigate("/dashboard");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDemoSignup = async () => {
    setError("");
    setBusy(true);
    try {
      await signInDemo(
        email.trim() || "aarav.sharma.demo@medimemory.local",
        fullName.trim() || "Aarav Sharma (Demo)"
      );
      showToast("Started Local Demonstration Mode.", "info");
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start demonstration session.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
          <div className="brand-logo" style={{ background: "var(--navy)", color: "var(--cyan)" }}>
            <ShieldCheck size={22} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.3rem", color: "var(--navy)" }}>MediMemory</h1>
            <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--text-muted)" }}>
              Create your personal health record vault
            </p>
          </div>
        </div>

        {!isSupabaseConfigured && (
          <div className="alert alert-info" style={{ marginBottom: 14 }}>
            <span>
              <strong>Supabase configuration required:</strong> {supabaseConfigError} You can still
              explore the workflow using <strong>Local Demonstration Mode</strong> below.
            </span>
          </div>
        )}

        {error && (
          <div className="alert alert-error" style={{ marginBottom: 14 }}>
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="alert alert-success" style={{ marginBottom: 14 }}>
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-name">
              Full Name
            </label>
            <div style={{ position: "relative" }}>
              <User
                size={16}
                style={{ position: "absolute", left: 12, top: 13, color: "var(--text-muted)" }}
              />
              <input
                id="reg-name"
                type="text"
                className="form-input"
                style={{ paddingLeft: 36 }}
                placeholder="Aarav Sharma"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-email">
              Email Address
            </label>
            <div style={{ position: "relative" }}>
              <Mail
                size={16}
                style={{ position: "absolute", left: 12, top: 13, color: "var(--text-muted)" }}
              />
              <input
                id="reg-email"
                type="email"
                className="form-input"
                style={{ paddingLeft: 36 }}
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-pass">
              Password
            </label>
            <div style={{ position: "relative" }}>
              <Lock
                size={16}
                style={{ position: "absolute", left: 12, top: 13, color: "var(--text-muted)" }}
              />
              <input
                id="reg-pass"
                type={showPassword ? "text" : "password"}
                className="form-input"
                style={{ paddingLeft: 36, paddingRight: 40 }}
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                style={{
                  position: "absolute",
                  right: 10,
                  top: 9,
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--text-muted)",
                }}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-confirm">
              Confirm Password
            </label>
            <input
              id="reg-confirm"
              type={showPassword ? "text" : "password"}
              className="form-input"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              fontSize: "0.82rem",
              color: "var(--text-secondary)",
              marginBottom: 16,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              style={{ marginTop: 3 }}
            />
            <span>
              I acknowledge the MediMemory privacy policy and understand that AI summaries are
              informational only and do not replace medical advice.
            </span>
          </label>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%", marginBottom: 10 }}
            disabled={busy}
          >
            {busy ? "Creating account..." : "Create Account"}
          </button>
        </form>

        <button
          type="button"
          className="btn btn-navy"
          style={{ width: "100%", marginBottom: 14 }}
          onClick={handleDemoSignup}
          disabled={busy}
        >
          <PlayCircle size={18} />
          Try in Local Demonstration Mode
        </button>

        <div style={{ textAlign: "center", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
          Already have an account? <Link to="/login">Sign in</Link>
        </div>
      </div>
    </div>
  );
};
