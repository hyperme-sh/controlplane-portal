"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

// Retained only to erase credentials created before the branding migration.
export const LEGACY_STORAGE_PREFIX = "panopticon";

export const API_KEY_STORAGE_KEY = "spanopticon.api_key_plaintext";
export const AUTH_MODE_KEY = "spanopticon.auth_mode";
export const M2M_TOKEN_KEY = "spanopticon.m2m_access_token";
export const M2M_CLIENT_ID_KEY = "spanopticon.m2m_client_id";
function clearLegacyTransportCookie() {
  if (typeof document === "undefined") return;
  for (const name of ["spanopticon_transport", `${LEGACY_STORAGE_PREFIX}_transport`]) {
    document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
  }
}

function clearOrphanPortalCredentials() {
  if (typeof window === "undefined") return;
  for (const key of ["api_key_plaintext", "m2m_access_token", "m2m_client_id", "auth_mode"]) {
    window.sessionStorage.removeItem(`${LEGACY_STORAGE_PREFIX}.${key}`);
  }
  window.localStorage.removeItem(`${LEGACY_STORAGE_PREFIX}.current_tenant_id`);
  window.sessionStorage.removeItem(API_KEY_STORAGE_KEY);
  window.sessionStorage.removeItem(M2M_TOKEN_KEY);
  window.sessionStorage.removeItem(M2M_CLIENT_ID_KEY);
  try {
    window.sessionStorage.setItem(AUTH_MODE_KEY, "oidc");
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "QuotaExceededError")) throw error;
    // OIDC is fixed in memory. Discard any stale mode if the marker cannot be written.
    window.sessionStorage.removeItem(AUTH_MODE_KEY);
  }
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
    clearLegacyTransportCookie();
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
