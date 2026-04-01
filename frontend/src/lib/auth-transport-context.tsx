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
export const M2M_TOKEN_KEY = "panopticon.m2m_access_token";
export const M2M_CLIENT_ID_KEY = "panopticon.m2m_client_id";
const TRANSPORT_COOKIE = "panopticon_transport";

function setTransportCookie(mode: AuthTransportMode) {
  if (typeof document === "undefined") return;
  const maxAge = 60 * 60 * 24 * 7;
  document.cookie = `${TRANSPORT_COOKIE}=${mode}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

export type AuthTransportMode = "oidc" | "api_key" | "client_credentials";

type AuthTransportValue = {
  mode: AuthTransportMode;
  apiKey: string | null;
  m2mAccessToken: string | null;
  setMode: (m: AuthTransportMode) => void;
  setApiKey: (key: string | null) => void;
  setM2mAccessToken: (token: string | null) => void;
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
  const [m2mAccessToken, setM2mAccessTokenState] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const fromCookie = document.cookie
      .split("; ")
      .find((row) => row.startsWith(`${TRANSPORT_COOKIE}=`))
      ?.split("=")[1];
    const m =
      (fromCookie as AuthTransportMode | undefined) ||
      (window.sessionStorage.getItem(AUTH_MODE_KEY) as AuthTransportMode | null);
    if (m === "api_key" || m === "oidc" || m === "client_credentials") {
      setModeState(m);
      setTransportCookie(m);
    }
    const k = window.sessionStorage.getItem(API_KEY_STORAGE_KEY);
    if (k) setApiKeyState(k);
    const m2m = window.sessionStorage.getItem(M2M_TOKEN_KEY);
    if (m2m) setM2mAccessTokenState(m2m);
  }, []);

  const setMode = useCallback((m: AuthTransportMode) => {
    setModeState(m);
    setTransportCookie(m);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(AUTH_MODE_KEY, m);
      if (m === "oidc") {
        window.sessionStorage.removeItem(API_KEY_STORAGE_KEY);
        window.sessionStorage.removeItem(M2M_TOKEN_KEY);
        setApiKeyState(null);
        setM2mAccessTokenState(null);
      }
      if (m === "api_key") {
        window.sessionStorage.removeItem(M2M_TOKEN_KEY);
        setM2mAccessTokenState(null);
      }
      if (m === "client_credentials") {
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

  const setM2mAccessToken = useCallback((token: string | null) => {
    setM2mAccessTokenState(token);
    if (typeof window !== "undefined") {
      if (token) window.sessionStorage.setItem(M2M_TOKEN_KEY, token);
      else window.sessionStorage.removeItem(M2M_TOKEN_KEY);
    }
  }, []);

  const value = useMemo(
    () => ({
      mode,
      apiKey,
      m2mAccessToken,
      setMode,
      setApiKey,
      setM2mAccessToken,
    }),
    [mode, apiKey, m2mAccessToken, setMode, setApiKey, setM2mAccessToken]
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
