"use client";

import { createContext, useContext, type ReactNode } from "react";

import {
  getEdgeAuthSnapshot,
  type EdgeTokenKind,
} from "@/lib/edge-openapi";

export type TenantSessionValue = {
  tokenKind: EdgeTokenKind;
  accessToken: string | null;
  switchError: string | null;
  switching: boolean;
  refresh?: () => void;
};

const TenantSessionContext = createContext<TenantSessionValue | null>(null);

export function TenantSessionProvider({
  value,
  children,
}: {
  value: TenantSessionValue;
  children: ReactNode;
}) {
  return (
    <TenantSessionContext.Provider value={value}>
      {children}
    </TenantSessionContext.Provider>
  );
}

export function useTenantSession(): TenantSessionValue {
  const ctx = useContext(TenantSessionContext);
  if (ctx) return ctx;
  const snap = getEdgeAuthSnapshot();
  return {
    tokenKind: snap.tokenKind,
    accessToken: null, // No reactive provider means no render-time authorization.
    switchError: null,
    switching: false,
  };
}
