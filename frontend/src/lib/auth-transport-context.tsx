"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export const API_KEY_STORAGE_KEY = "panopticon.api_key_plaintext";
export const AUTH_MODE_KEY = "panopticon.auth_mode";
const TRANSPORT_COOKIE = "panopticon_transport";

function setTransportCookie(mode: AuthTransportMode) {
  if (typeof document === "undefined") return;
  const maxAge = 60 * 60 * 24 * 7;
  document.cookie = `${TRANSPORT_COOKIE}=${mode}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

export type AuthTransportMode = "oidc" | "api_key";

type AuthTransportValue = {
  mode: AuthTransportMode;
  apiKey: string | null;
  setMode: (m: AuthTransportMode) => void;
  setApiKey: (key: string | null) => void;
};

const AuthTransportContext = createContext<AuthTransportValue | undefined>(
  undefined
);

export function AuthTransportProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mode, setModeState] = useState<AuthTransportMode>("oidc");
  const [apiKey, setApiKeyState] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const fromCookie = document.cookie
      .split("; ")
      .find((row) => row.startsWith(`${TRANSPORT_COOKIE}=`))
      ?.split("=")[1];
    const m =
      (fromCookie as AuthTransportMode | undefined) ||
      (window.sessionStorage.getItem(AUTH_MODE_KEY) as AuthTransportMode | null);
    if (m === "api_key" || m === "oidc") {
      setModeState(m);
      setTransportCookie(m);
    }
    const k = window.sessionStorage.getItem(API_KEY_STORAGE_KEY);
    if (k) setApiKeyState(k);
  }, []);

  const setMode = useCallback((m: AuthTransportMode) => {
    setModeState(m);
    setTransportCookie(m);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(AUTH_MODE_KEY, m);
      if (m === "oidc") {
        window.sessionStorage.removeItem(API_KEY_STORAGE_KEY);
        setApiKeyState(null);
      }
    }
  }, []);

  const setApiKey = useCallback((key: string | null) => {
    setApiKeyState(key);
    if (typeof window !== "undefined") {
      if (key) window.sessionStorage.setItem(API_KEY_STORAGE_KEY, key);
      else window.sessionStorage.removeItem(API_KEY_STORAGE_KEY);
    }
  }, []);

  const value = useMemo(
    () => ({ mode, apiKey, setMode, setApiKey }),
    [mode, apiKey, setMode, setApiKey]
  );

  return (
    <AuthTransportContext.Provider value={value}>
      {children}
    </AuthTransportContext.Provider>
  );
}

export function useAuthTransport() {
  const ctx = useContext(AuthTransportContext);
  if (!ctx)
    throw new Error("useAuthTransport must be used within AuthTransportProvider");
  return ctx;
}
