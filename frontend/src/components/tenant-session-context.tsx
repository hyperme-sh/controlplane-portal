"use client";

import { createContext, useContext, type ReactNode } from "react";

import {
  getGatewayAuthSnapshot,
  type GatewayTokenKind,
} from "@/lib/gateway-openapi";

export type TenantSessionValue = {
  tokenKind: GatewayTokenKind;
  switchError: string | null;
  switching: boolean;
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
  const snap = getGatewayAuthSnapshot();
  return {
    tokenKind: snap.tokenKind,
    switchError: null,
    switching: false,
  };
}
