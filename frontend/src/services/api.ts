import axios from "axios";
import { supabase } from "../lib/supabaseClient";
import { BackendHealth } from "../types";

const rawApiUrl = import.meta.env.VITE_API_URL?.toString().trim();
export const API_BASE_URL =
  rawApiUrl !== undefined && rawApiUrl !== ""
    ? rawApiUrl.replace(/\/+$/, "")
    : import.meta.env.PROD
      ? ""
      : "http://localhost:8000";

const TOKEN_STORAGE_KEY = "medimemory_access_token";
const AUTH_MODE_KEY = "medimemory_auth_mode";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredSession(token: string | null, mode: string | null): void {
  if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
  else localStorage.removeItem(TOKEN_STORAGE_KEY);

  if (mode) localStorage.setItem(AUTH_MODE_KEY, mode);
  else localStorage.removeItem(AUTH_MODE_KEY);
}

export function getStoredAuthMode(): string | null {
  return localStorage.getItem(AUTH_MODE_KEY);
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

apiClient.interceptors.request.use(async (config) => {
  const mode = getStoredAuthMode();
  let token: string | null = null;

  // Always fetch the latest Supabase access token when authenticated via Supabase
  if (supabase && mode !== "demo-backend" && mode !== "demo-local") {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        token = data.session.access_token;
        setStoredSession(token, "supabase");
      }
    } catch {
      // ignore session lookup error and fall back to stored token if any
    }
  }

  if (!token) {
    token = getStoredToken();
  }

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let onUnauthorizedCallback: (() => void) | null = null;

export function registerUnauthorizedHandler(cb: () => void): void {
  onUnauthorizedCallback = cb;
}

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401 && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    const detail = error?.response?.data?.detail;
    if (typeof detail === "string" && detail.trim()) {
      return Promise.reject(new Error(detail));
    }
    if (error?.message) {
      return Promise.reject(new Error(error.message));
    }
    return Promise.reject(new Error("Request failed"));
  }
);

export async function fetchBackendHealth(): Promise<BackendHealth | null> {
  try {
    const resp = await axios.get<BackendHealth>(`${API_BASE_URL}/health`, { timeout: 2500 });
    return resp.data;
  } catch {
    return null;
  }
}
