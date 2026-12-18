import { createClient, SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.toString().trim() || "";
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.toString().trim() ||
  import.meta.env.VITE_SUPABASE_ANON_KEY?.toString().trim() ||
  "";

function validateConfig(): string | null {
  if (!SUPABASE_URL && !SUPABASE_PUBLISHABLE_KEY) {
    return "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env.";
  }
  if (!SUPABASE_URL) {
    return "Missing VITE_SUPABASE_URL in frontend/.env.";
  }
  if (!/^https?:\/\/.+/i.test(SUPABASE_URL)) {
    return "Invalid VITE_SUPABASE_URL format. It must start with https:// or http://.";
  }
  if (!SUPABASE_PUBLISHABLE_KEY) {
    return "Missing VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env.";
  }
  return null;
}

export const supabaseConfigError: string | null = validateConfig();
export const isSupabaseConfigured: boolean = supabaseConfigError === null;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function requireSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      supabaseConfigError ||
        "Supabase client is unavailable. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY."
    );
  }
  return supabase;
}
