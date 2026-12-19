import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  Bot,
  Calendar,
  FileText,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Pill,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { healthcareService } from "../../services/healthcare";
import { AppNotification } from "../../types";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/documents", label: "Medical Documents", icon: FileText },
  { to: "/ai-assistant", label: "AI Assistant", icon: Bot },
  { to: "/voice-assistant", label: "Voice Assistant", icon: Mic },
  { to: "/medications", label: "Medications", icon: Pill },
  { to: "/appointments", label: "Appointments", icon: Calendar },
  { to: "/family", label: "Family Profiles", icon: Users },
  { to: "/timeline", label: "Health Timeline", icon: Activity },
  { to: "/emergency-card", label: "Emergency Medical Card", icon: HeartPulse },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/settings", label: "Settings & Audit", icon: Settings },
];

const MOBILE_NAV = [
  { to: "/dashboard", label: "Home", icon: LayoutDashboard },
  { to: "/documents", label: "Docs", icon: FileText },
  { to: "/ai-assistant", label: "AI Chat", icon: Bot },
  { to: "/medications", label: "Meds", icon: Pill },
  { to: "/emergency-card", label: "Card", icon: HeartPulse },
];

export const AppLayout: React.FC = () => {
  const { user, authMode, backendHealth, unreadCount, signOut, refreshUnreadCount } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [recentNotifs, setRecentNotifs] = useState<AppNotification[]>([]);

  useEffect(() => {
    setSidebarOpen(false);
    setNotifDropdownOpen(false);
    setProfileDropdownOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!authMode || authMode === "demo-local") return;
    let active = true;
    const sweep = async () => {
      try {
        const res = await healthcareService.processDueReminders(authMode);
        if (active && res.triggered > 0) {
          await refreshUnreadCount();
        }
      } catch {
        // ignore periodic background check errors
      }
    };
    sweep();
    const timer = window.setInterval(sweep, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [authMode, refreshUnreadCount]);

  const toggleNotifDropdown = async () => {
    const next = !notifDropdownOpen;
    setNotifDropdownOpen(next);
    setProfileDropdownOpen(false);
    if (next && authMode) {
      try {
        const items = await healthcareService.listNotifications(authMode);
        setRecentNotifs(items.slice(0, 5));
        await refreshUnreadCount();
      } catch {
        // ignore
      }
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate("/login");
  };

  const initials = (user?.full_name || "MM")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const isRealAuth = authMode === "supabase";

  return (
    <div className="app-shell">
      <div
        className={`sidebar-overlay ${sidebarOpen ? "open" : ""}`}
        onClick={() => setSidebarOpen(false)}
      />
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`} aria-label="Primary navigation">
        <div className="sidebar-brand">
          <div className="brand-logo">
            <ShieldCheck size={22} />
          </div>
          <div className="brand-text">
            <h1>MediMemory</h1>
            <span>One Secure Memory</span>
          </div>
          <button
            type="button"
            className="mobile-menu-btn"
            style={{ marginLeft: "auto", color: "#fff", borderColor: "rgba(255,255,255,0.2)" }}
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.to === "/notifications" && unreadCount > 0 && (
                  <span className="nav-badge">{unreadCount}</span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button type="button" className="nav-item" onClick={handleLogout}>
            <LogOut size={18} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={20} />
            </button>
            <span className={`mode-pill ${isRealAuth ? "real" : ""}`}>
              <ShieldCheck size={14} />
              {authMode === "supabase"
                ? "Supabase Auth + FastAPI"
                : authMode === "demo-backend"
                  ? "Local Demo Mode (FastAPI + SQLite)"
                  : "Demo Data Mode (Frontend Sample)"}
            </span>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              onClick={toggleNotifDropdown}
              aria-label="Notifications"
            >
              <Bell size={18} />
              {unreadCount > 0 && <span className="notif-dot">{unreadCount}</span>}
            </button>

            <button
              type="button"
              className="profile-btn"
              onClick={() => {
                setProfileDropdownOpen((v) => !v);
                setNotifDropdownOpen(false);
              }}
              aria-label="User profile menu"
            >
              <div className="avatar-circle">{initials}</div>
              <span style={{ fontSize: "0.86rem", fontWeight: 600 }}>
                {user?.full_name || "User"}
              </span>
            </button>

            {notifDropdownOpen && (
              <div className="dropdown-panel">
                <div
                  style={{
                    padding: "12px 14px",
                    borderBottom: "1px solid var(--border)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <strong style={{ fontSize: "0.88rem", color: "var(--navy)" }}>
                    Notifications
                  </strong>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => navigate("/notifications")}
                  >
                    View all
                  </button>
                </div>
                <div style={{ maxHeight: 260, overflowY: "auto" }}>
                  {recentNotifs.length === 0 ? (
                    <div style={{ padding: 16, fontSize: "0.85rem", color: "var(--text-muted)" }}>
                      No notifications yet.
                    </div>
                  ) : (
                    recentNotifs.map((n) => (
                      <div
                        key={n.id}
                        style={{
                          padding: "10px 14px",
                          borderBottom: "1px solid var(--border)",
                          background: n.is_read ? "#fff" : "#f0f9ff",
                        }}
                      >
                        <div style={{ fontSize: "0.83rem", fontWeight: 600, color: "var(--navy)" }}>
                          {n.title}
                        </div>
                        <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                          {n.message}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {profileDropdownOpen && (
              <div className="dropdown-panel" style={{ width: 240 }}>
                <div style={{ padding: "12px 14px", borderBottom: "1px solid var(--border)" }}>
                  <div style={{ fontWeight: 600, fontSize: "0.9rem", color: "var(--navy)" }}>
                    {user?.full_name}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                    {user?.email}
                  </div>
                </div>
                <div style={{ padding: 8, display: "flex", flexDirection: "column", gap: 4 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: "flex-start" }}
                    onClick={() => navigate("/settings")}
                  >
                    <Settings size={15} /> Settings & Security Log
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    style={{ justifyContent: "flex-start" }}
                    onClick={handleLogout}
                  >
                    <LogOut size={15} /> Logout
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="page-content">
          {authMode !== "demo-local" &&
            backendHealth &&
            backendHealth.capabilities.database_persistent === false && (
              <div className="alert alert-warning" style={{ marginBottom: 16 }}>
                <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>Temporary Serverless Storage Active:</strong> No external PostgreSQL{" "}
                  <code>DATABASE_URL</code> is connected yet, so uploaded records reset after
                  serverless restarts. Connect Supabase PostgreSQL or Vercel Neon Postgres in your
                  Vercel environment variables for permanent persistence across logins.
                </div>
              </div>
            )}
          <Outlet />
        </main>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Mobile quick navigation">
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `mobile-bottom-link ${isActive ? "active" : ""}`}
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};
