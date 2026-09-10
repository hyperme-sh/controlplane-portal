"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";

import { useAuthTransport } from "@/lib/auth-transport-context";
import {
  getGatewayBaseUrl,
  setGatewayAuthSnapshot,
} from "@/lib/gateway-openapi";
import { useTenant } from "@/lib/tenant-context";

/**
 * Keeps openapi-fetch middleware headers in sync with NextAuth session + tenant + API key mode.
 * After tenant select, exchanges the Keycloak/M2M token for a tenant-session JWT
 * so api-keys mint sees tenant_id in the access token (not header-only).
 */
export function GatewayAuthSync() {
  const { data: session, status } = useSession();
  const { tenantId } = useTenant();
  const { mode, apiKey, m2mAccessToken } = useAuthTransport();
  const [scopedToken, setScopedToken] = useState<string | null>(null);
  const [scopedFor, setScopedFor] = useState<string | null>(null);
  const [scopedSource, setScopedSource] = useState<string | null>(null);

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
      return;
    }
    if (!tenantId || !sourceToken) {
      setScopedToken(null);
      setScopedFor(null);
      setScopedSource(null);
      return;
    }
    if (
      scopedFor === tenantId &&
      scopedSource === sourceToken &&
      scopedToken
    ) {
      return;
    }

    const controller = new AbortController();
    const tenant = tenantId;
    const source = sourceToken;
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
          setScopedToken(null);
          setScopedFor(null);
          setScopedSource(null);
          return;
        }
        const body = (await r.json()) as { access_token?: string };
        if (body.access_token) {
          setScopedToken(body.access_token);
          setScopedFor(tenant);
          setScopedSource(source);
        }
      } catch {
        if (controller.signal.aborted) return;
        setScopedToken(null);
        setScopedFor(null);
        setScopedSource(null);
      }
    })();
    return () => controller.abort();
  }, [mode, sourceToken, tenantId, scopedFor, scopedSource, scopedToken]);

  useEffect(() => {
    const accessToken =
      mode === "api_key"
        ? null
        : scopedFor === tenantId && scopedToken
          ? scopedToken
          : sourceToken;
    setGatewayAuthSnapshot({
      mode,
      accessToken,
      apiKey: mode === "api_key" ? apiKey : null,
      tenantId,
    });
  }, [
    apiKey,
    mode,
    scopedFor,
    scopedToken,
    sourceToken,
    tenantId,
  ]);

  return null;
}
