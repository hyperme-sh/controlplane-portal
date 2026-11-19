"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import { publicSetting } from "./public-runtime-config";

export const TENANT_STORAGE_KEY = "spanopticon.current_tenant_id";

export function validTenantId(id: string | null): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

type TenantContextValue = {
  initialized: boolean;
  tenantId: string | null;
  setTenantId: (id: string | null) => void;
};

const TenantContext = createContext<TenantContextValue | undefined>(undefined);

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const [initialized, setInitialized] = useState(false);
  const [tenantId, setTenantState] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setInitialized(true);
    const landing = publicSetting("NEXT_PUBLIC_LOGIN_TENANT_ID") ?? null;
    if (validTenantId(landing)) {
      setTenantState(landing);
      return;
    }
    if (landing !== null || publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true") {
      window.localStorage.removeItem(TENANT_STORAGE_KEY);
      return;
    }
    const v = window.localStorage.getItem(TENANT_STORAGE_KEY);
    if (validTenantId(v)) {
      setTenantState(v);
    } else {
      window.localStorage.removeItem(TENANT_STORAGE_KEY);
    }
  }, []);

  const setTenantId = useCallback((id: string | null) => {
    if (id !== null && !validTenantId(id)) return;
    const landing = publicSetting("NEXT_PUBLIC_LOGIN_TENANT_ID") ?? null;
    if (id === null && validTenantId(landing)) id = landing;
    setTenantState(id);
    if (typeof window !== "undefined") {
      if (id) window.localStorage.setItem(TENANT_STORAGE_KEY, id);
      else window.localStorage.removeItem(TENANT_STORAGE_KEY);
    }
  }, []);

  return (
    <TenantContext.Provider value={{ tenantId, setTenantId, initialized }}>
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error("useTenant must be used within TenantProvider");
  return ctx;
}
