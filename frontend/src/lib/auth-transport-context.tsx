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

function clearOrphanPortalCredentials() {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(API_KEY_STORAGE_KEY);
  window.sessionStorage.removeItem(M2M_TOKEN_KEY);
  window.sessionStorage.removeItem(M2M_CLIENT_ID_KEY);
  window.sessionStorage.setItem(AUTH_MODE_KEY, "oidc");
  setTransportCookie("oidc");
}

/** Portal humans are OIDC + PKCE only. Legacy names stay for type compat. */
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
  const [mode] = useState<AuthTransportMode>("oidc");
  const [apiKey] = useState<string | null>(null);
  const [m2mAccessToken] = useState<string | null>(null);

  useEffect(() => {
    clearOrphanPortalCredentials();
  }, []);

  const setMode = useCallback((_m: AuthTransportMode) => {
    clearOrphanPortalCredentials();
  }, []);

  const setApiKey = useCallback((_key: string | null) => {
    clearOrphanPortalCredentials();
  }, []);

  const setM2mAccessToken = useCallback((_token: string | null) => {
    clearOrphanPortalCredentials();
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
