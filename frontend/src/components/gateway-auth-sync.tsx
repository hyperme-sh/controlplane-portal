"use client";

import { useSession } from "next-auth/react";
import { useEffect } from "react";

import { useAuthTransport } from "@/lib/auth-transport-context";
import { setGatewayAuthSnapshot } from "@/lib/gateway-openapi";
import { useTenant } from "@/lib/tenant-context";

/**
 * Keeps openapi-fetch middleware headers in sync with NextAuth session + tenant + API key mode.
 */
export function GatewayAuthSync() {
  const { data: session, status } = useSession();
  const { tenantId } = useTenant();
  const { mode, apiKey, m2mAccessToken } = useAuthTransport();

  useEffect(() => {
    const oidcToken =
      status === "authenticated" ? (session?.accessToken ?? null) : null;
    const accessToken =
      mode === "client_credentials"
        ? m2mAccessToken
        : mode === "oidc"
          ? oidcToken
          : null;
    setGatewayAuthSnapshot({
      mode,
      accessToken,
      apiKey: mode === "api_key" ? apiKey : null,
      tenantId,
    });
  }, [session?.accessToken, status, mode, apiKey, m2mAccessToken, tenantId]);

  return null;
}
