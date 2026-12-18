import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail, PlayCircle, ShieldCheck } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";

export const Login: React.FC = () => {
  const {
    login,
    sendPasswordReset,
    signInDemo,
    isSupabaseConfigured,
    supabaseConfigError,
    backendHealth,
  } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    if (!email.trim() || !password) {
      setError("Please enter both your email address and password.");
      return;
    }
    setBusy(true);
    try {
      await login(email.trim(), password);
      showToast("Signed in with Supabase.", "success");
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sign in.");
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setError("");
    setInfo("");
    if (!email.trim()) {
      setError("Enter your email address above first so we can send a password reset link.");
      return;
    }
    try {
      await sendPasswordReset(email.trim());
      setInfo("Password reset instructions sent if this email is registered in Supabase.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send password reset.");
    }
  };

  const handleDemoLogin = async () => {
    setError("");
    setBusy(true);
    try {
      await signInDemo("aarav.sharma.demo@medimemory.local", "Aarav Sharma (Demo)");
      showToast("Entered Local Demonstration Mode.", "info");
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start demonstration mode.");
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
              Your Health Records. One Secure Memory.
            </p>
          </div>
        </div>

        <h2 style={{ margin: "0 0 6px", fontSize: "1.15rem", color: "var(--navy)" }}>
          Sign in to your account
        </h2>
        <p style={{ margin: "0 0 18px", fontSize: "0.87rem", color: "var(--text-secondary)" }}>
          Access your verified medical records, medications, and AI health assistant.
        </p>

        {!isSupabaseConfigured && (
          <div className="alert alert-info" style={{ marginBottom: 16 }}>
            <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Supabase configuration required:</strong> {supabaseConfigError} You can also
              use <strong>Local Demonstration Mode</strong> below
              {backendHealth ? " connected to FastAPI" : " with fictional Demo data"}.
            </div>
          </div>
        )}

        {error && (
          <div className="alert alert-error" style={{ marginBottom: 14 }}>
            <span>{error}</span>
          </div>
        )}
        {info && (
          <div className="alert alert-success" style={{ marginBottom: 14 }}>
            <span>{info}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">
              Email Address
            </label>
            <div style={{ position: "relative" }}>
              <Mail
                size={16}
                style={{ position: "absolute", left: 12, top: 13, color: "var(--text-muted)" }}
              />
              <input
                id="login-email"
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
            <label className="form-label" htmlFor="login-password">
              Password
            </label>
            <div style={{ position: "relative" }}>
              <Lock
                size={16}
                style={{ position: "absolute", left: 12, top: 13, color: "var(--text-muted)" }}
              />
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                className="form-input"
                style={{ paddingLeft: 36, paddingRight: 40 }}
                placeholder="Enter your password"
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

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 16,
              fontSize: "0.84rem",
            }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={rememberSession}
                onChange={(e) => setRememberSession(e.target.checked)}
              />
              Remember session
            </label>
            <button
              type="button"
              onClick={handleForgotPassword}
              style={{
                background: "none",
                border: "none",
                color: "var(--medical-blue)",
                cursor: "pointer",
                fontWeight: 600,
                padding: 0,
              }}
            >
              Forgot password?
            </button>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%", marginBottom: 10 }}
            disabled={busy}
          >
            {busy ? "Signing in..." : "Login with Supabase"}
          </button>
        </form>

        <button
          type="button"
          className="btn btn-navy"
          style={{ width: "100%", marginBottom: 16 }}
          onClick={handleDemoLogin}
          disabled={busy}
        >
          <PlayCircle size={18} />
          Enter Local Demonstration Mode
        </button>

        <div style={{ textAlign: "center", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
          New to MediMemory? <Link to="/register">Create an account</Link>
        </div>
      </div>
    </div>
  );
};
