import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Session, User as SupabaseUser } from "@supabase/supabase-js";
import { AuthMode, BackendHealth, UserProfile } from "../types";
import {
  fetchBackendHealth,
  getStoredAuthMode,
  getStoredToken,
  registerUnauthorizedHandler,
  setStoredSession,
} from "../services/api";
import {
  getCurrentSession,
  isSupabaseConfigured,
  loginDemoMode,
  loginUser,
  logoutUser,
  registerUser,
  resetPassword,
  supabase,
  supabaseConfigError,
} from "../services/auth";
import { healthcareService } from "../services/healthcare";
import { mockStore } from "../services/mock/mockStore";

interface AuthContextValue {
  user: UserProfile | null;
  supabaseUser: SupabaseUser | null;
  session: Session | null;
  authMode: AuthMode | null;
  loading: boolean;
  isAuthenticated: boolean;
  isSupabaseConfigured: boolean;
  supabaseConfigError: string | null;
  backendHealth: BackendHealth | null;
  unreadCount: number;
  refreshUnreadCount: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  logout: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signInDemo: (email?: string, fullName?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapSupabaseUserFallback(su: SupabaseUser): UserProfile {
  const meta = (su.user_metadata || {}) as Record<string, unknown>;
  return {
    id: su.id,
    email: su.email || "",
    full_name: String(meta.full_name || meta.name || su.email?.split("@")[0] || "MediMemory User"),
    phone: su.phone || "",
    preferred_language: "en",
    auth_provider: "supabase",
    created_at: su.created_at || new Date().toISOString(),
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [supabaseUser, setSupabaseUser] = useState<SupabaseUser | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [loading, setLoading] = useState(true);
  const [backendHealth, setBackendHealth] = useState<BackendHealth | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    if (!authMode) return;
    try {
      const notifs = await healthcareService.listNotifications(authMode);
      setUnreadCount(notifs.filter((n) => !n.is_read).length);
    } catch {
      // ignore transient notification polling failure
    }
  }, [authMode]);

  const refreshProfile = useCallback(async () => {
    if (!authMode) return;
    const profile = await healthcareService.getProfile(authMode);
    setUser(profile);
  }, [authMode]);

  const syncBackendProfile = useCallback(async (su: SupabaseUser, activeSession: Session) => {
    setStoredSession(activeSession.access_token, "supabase");
    setSession(activeSession);
    setSupabaseUser(su);
    setAuthMode("supabase");
    try {
      const profile = await healthcareService.getProfile("supabase");
      setUser(profile);
    } catch {
      // Fallback to verified Supabase user claims if backend is temporarily unreachable
      setUser(mapSupabaseUserFallback(su));
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } finally {
      setSession(null);
      setSupabaseUser(null);
      setUser(null);
      setAuthMode(null);
      setUnreadCount(0);
    }
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      const prevMode = getStoredAuthMode();
      setStoredSession(null, null);
      setSession(null);
      setSupabaseUser(null);
      setUser(null);
      setAuthMode(null);
      setUnreadCount(0);
      if (prevMode === "supabase" && supabase) {
        void supabase.auth.signOut();
      }
    });
  }, []);

  // Restore session on initial mount + subscribe to Supabase onAuthStateChange
  useEffect(() => {
    let active = true;

    (async () => {
      const health = await fetchBackendHealth();
      if (active) setBackendHealth(health);

      // 1. Check Supabase session first when configured
      if (supabase) {
        const currentSession = await getCurrentSession();
        if (currentSession?.user && active) {
          await syncBackendProfile(currentSession.user, currentSession);
          if (active) setLoading(false);
          return;
        }
      }

      // 2. Otherwise check explicit local demo session if previously started
      const savedToken = getStoredToken();
      const savedMode = getStoredAuthMode() as AuthMode | null;

      if (savedMode === "demo-local" && savedToken) {
        if (active) {
          setUser(mockStore.getProfile());
          setAuthMode("demo-local");
          setUnreadCount(mockStore.listNotifications().filter((n) => !n.is_read).length);
          setLoading(false);
        }
        return;
      }

      if (savedToken && savedMode === "demo-backend") {
        try {
          const profile = await healthcareService.getProfile("demo-backend");
          if (active) {
            setUser(profile);
            setAuthMode("demo-backend");
          }
        } catch {
          setStoredSession(null, null);
        }
      }

      if (active) setLoading(false);
    })();

    let subscription: { unsubscribe: () => void } | null = null;
    if (supabase) {
      const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
        if (!active) return;

        if (event === "SIGNED_OUT" || !nextSession) {
          if (getStoredAuthMode() === "supabase") {
            setStoredSession(null, null);
            setSession(null);
            setSupabaseUser(null);
            setUser(null);
            setAuthMode(null);
            setUnreadCount(0);
          }
          return;
        }

        setSession(nextSession);
        setSupabaseUser(nextSession.user);
        setStoredSession(nextSession.access_token, "supabase");
        setAuthMode("supabase");

        if (event === "SIGNED_IN" || event === "USER_UPDATED") {
          void healthcareService
            .getProfile("supabase")
            .then((profile) => {
              if (active) setUser(profile);
            })
            .catch(() => {
              if (active && nextSession.user) {
                setUser(mapSupabaseUserFallback(nextSession.user));
              }
            });
        }
      });
      subscription = data.subscription;
    }

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [syncBackendProfile]);

  useEffect(() => {
    if (authMode) {
      refreshUnreadCount();
    }
  }, [authMode, refreshUnreadCount]);

  const login = async (email: string, password: string) => {
    const res = await loginUser(email, password);
    await syncBackendProfile(res.user, res.session);
  };

  const register = async (fullName: string, email: string, password: string) => {
    const res = await registerUser(fullName, email, password);
    if (res.session && res.user) {
      await syncBackendProfile(res.user, res.session);
    }
    return { needsEmailConfirmation: res.needsEmailConfirmation };
  };

  const signInDemo = async (
    email = "aarav.sharma.demo@medimemory.local",
    fullName = "Aarav Sharma (Demo)"
  ) => {
    const res = await loginDemoMode(email, fullName);
    setSession(null);
    setSupabaseUser(null);
    setUser(res.user);
    setAuthMode(res.mode);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        supabaseUser,
        session,
        authMode,
        loading,
        isAuthenticated: Boolean(user && (authMode !== "supabase" || session)),
        isSupabaseConfigured,
        supabaseConfigError,
        backendHealth,
        unreadCount,
        refreshUnreadCount,
        refreshProfile,
        login,
        register,
        logout,
        sendPasswordReset: resetPassword,
        signInDemo,
        signOut: logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
