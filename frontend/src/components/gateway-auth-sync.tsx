"use client";

import { useSession } from "next-auth/react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { TenantSessionProvider } from "@/components/tenant-session-context";
import { useAuthTransport } from "@/lib/auth-transport-context";
import {
  getGatewayBaseUrl,
  setGatewayAuthSnapshot,
  type GatewayTokenKind,
} from "@/lib/gateway-openapi";
import { useTenant } from "@/lib/tenant-context";

function switchTenantMessage(status: number, body: unknown): string {
  if (body && typeof body === "object") {
    const rec = body as { error?: unknown; detail?: unknown };
    if (typeof rec.error === "string" && rec.error.trim()) return rec.error;
    if (typeof rec.detail === "string" && rec.detail.trim()) return rec.detail;
  }
  return `switch-tenant: ${status}`;
}

/**
 * Keeps openapi-fetch middleware headers in sync with NextAuth session + tenant + API key mode.
 * After tenant select, exchanges the Keycloak/M2M token for a tenant-session JWT
 * so payment-service get_current_tenant sees tenant_id in the access token.
 * A selected tenant never falls back to the raw OIDC token on the snapshot.
 */
export function GatewayAuthSync({ children }: { children?: ReactNode }) {
  const { data: session, status } = useSession();
  const { tenantId } = useTenant();
  const { mode, apiKey, m2mAccessToken } = useAuthTransport();
  const [scopedToken, setScopedToken] = useState<string | null>(null);
  const [scopedFor, setScopedFor] = useState<string | null>(null);
  const [scopedSource, setScopedSource] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);

  const oidcToken =
    status === "authenticated" ? (session?.accessToken ?? null) : null;
  const sourceToken =
    mode === "client_credentials"
      ? m2mAccessToken
      : mode === "oidc"
        ? oidcToken
        : null;

  useEffect(() => {
    if (mode === "api_key") {
      setScopedToken(null);
      setScopedFor(null);
      setScopedSource(null);
      setSwitchError(null);
      setSwitching(false);
      return;
    }
    if (!tenantId || !sourceToken) {
      setScopedToken(null);
      setScopedFor(null);
      setScopedSource(null);
      setSwitchError(null);
      setSwitching(false);
      return;
    }
    if (
      scopedFor === tenantId &&
      scopedSource === sourceToken &&
      scopedToken
    ) {
      setSwitching(false);
      return;
    }

    const controller = new AbortController();
    const tenant = tenantId;
    const source = sourceToken;
    setSwitching(true);
    setSwitchError(null);
    void (async () => {
      try {
        const r = await fetch(`${getGatewayBaseUrl()}/auth/switch-tenant`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${source}`,
            "Content-Type": "application/json",
            "X-Tenant-ID": tenant,
          },
          body: JSON.stringify({ tenant_id: tenant }),
          signal: controller.signal,
        });
        if (!r.ok) {
          let body: unknown = null;
          try {
            body = await r.json();
          } catch {
            /* keep status text */
          }
          if (controller.signal.aborted) return;
          setScopedToken(null);
          setScopedFor(null);
          setScopedSource(null);
          setSwitchError(switchTenantMessage(r.status, body));
          setSwitching(false);
          return;
        }
        const body = (await r.json()) as { access_token?: string };
        if (controller.signal.aborted) return;
        if (body.access_token) {
          setScopedToken(body.access_token);
          setScopedFor(tenant);
          setScopedSource(source);
          setSwitchError(null);
        } else {
          setScopedToken(null);
          setScopedFor(null);
          setScopedSource(null);
          setSwitchError("switch-tenant: missing access_token");
        }
        setSwitching(false);
      } catch {
        if (controller.signal.aborted) return;
        setScopedToken(null);
        setScopedFor(null);
        setScopedSource(null);
        setSwitchError("switch-tenant: request failed");
        setSwitching(false);
      }
    })();
    return () => controller.abort();
  }, [mode, sourceToken, tenantId, scopedFor, scopedSource, scopedToken]);

  const tokenKind: GatewayTokenKind = useMemo(() => {
    if (mode === "api_key") return "api_key";
    if (tenantId && scopedFor === tenantId && scopedToken) {
      return "tenant_session";
    }
    if (tenantId) return "none";
    if (sourceToken) return "oidc";
    return "none";
  }, [mode, scopedFor, scopedToken, sourceToken, tenantId]);

  useEffect(() => {
    if (mode === "api_key") {
      setGatewayAuthSnapshot({
        mode,
        accessToken: null,
        apiKey,
        tenantId,
        tokenKind: "api_key",
      });
      return;
    }
    if (tenantId && scopedFor === tenantId && scopedToken) {
      setGatewayAuthSnapshot({
        mode,
        accessToken: scopedToken,
        apiKey: null,
        tenantId,
        tokenKind: "tenant_session",
      });
      return;
    }
    if (tenantId) {
      setGatewayAuthSnapshot({
        mode,
        accessToken: null,
        apiKey: null,
        tenantId,
        tokenKind: "none",
      });
      return;
    }
    setGatewayAuthSnapshot({
      mode,
      accessToken: sourceToken,
      apiKey: null,
      tenantId: null,
      tokenKind: sourceToken ? "oidc" : "none",
    });
  }, [apiKey, mode, scopedFor, scopedToken, sourceToken, tenantId]);

  return (
    <TenantSessionProvider
      value={{
        tokenKind,
        switchError,
        switching,
      }}
    >
      {children ?? null}
    </TenantSessionProvider>
  );
}
