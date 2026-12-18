import type { Session, User } from "@supabase/supabase-js";
import {
  isSupabaseConfigured,
  requireSupabaseClient,
  supabase,
  supabaseConfigError,
} from "../lib/supabaseClient";
import { AuthMode, UserProfile } from "../types";
import { apiClient, setStoredSession } from "./api";
import { mockStore } from "./mock/mockStore";

export { isSupabaseConfigured, supabase, supabaseConfigError };

export interface RegisterResult {
  user: User | null;
  session: Session | null;
  needsEmailConfirmation: boolean;
}

export interface LoginResult {
  user: User;
  session: Session;
}

export async function registerUser(
  fullName: string,
  email: string,
  password: string
): Promise<RegisterResult> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        full_name: fullName.trim(),
      },
    },
  });

  if (error) {
    throw new Error(error.message);
  }

  if (data.session) {
    setStoredSession(data.session.access_token, "supabase");
  }

  return {
    user: data.user,
    session: data.session,
    needsEmailConfirmation: !data.session,
  };
}

export async function loginUser(email: string, password: string): Promise<LoginResult> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error || !data.session || !data.user) {
    throw new Error(error?.message || "Invalid email or password.");
  }

  setStoredSession(data.session.access_token, "supabase");
  return {
    user: data.user,
    session: data.session,
  };
}

export async function logoutUser(): Promise<void> {
  if (supabase) {
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(error.message);
    }
  }
  setStoredSession(null, null);
}

export async function getCurrentSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    return null;
  }
  return data.session;
}

export async function getCurrentUser(): Promise<User | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    return null;
  }
  return data.user;
}

export async function resetPassword(email: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/login`,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export interface DemoSessionResult {
  user: UserProfile;
  mode: AuthMode;
}

export async function loginDemoMode(email: string, fullName: string): Promise<DemoSessionResult> {
  try {
    const resp = await apiClient.post<{
      access_token: string;
      user: UserProfile;
    }>("/api/auth/demo-session", { email, full_name: fullName }, { timeout: 2500 });
    setStoredSession(resp.data.access_token, "demo-backend");
    return { user: resp.data.user, mode: "demo-backend" };
  } catch {
    setStoredSession("local-demo-session", "demo-local");
    const user = mockStore.reset({ email, full_name: fullName, auth_provider: "demo-local" });
    return { user, mode: "demo-local" };
  }
}
