"use client";
import {nightlySessionUrl} from "@/lib/nightly-session-url";

import { serviceFetch } from "@/lib/service-connectivity";
import { usePortalAccountRetired } from "@/lib/portal-account-retirement";
import { publicSetting } from "@/lib/public-runtime-config";
import { ConfiguredScopeSync } from "./configured-scope-sync";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { TenantSessionProvider } from "@/components/tenant-session-context";
import {
  getGatewayBaseUrl,
  setGatewayAuthSnapshot,
  type EdgeTokenKind,
} from "@/lib/edge-openapi";
import {certificationAccount,certificationScope,loadCertificationIntents,clearCertificationIntents} from "@/lib/operator/certification-intents";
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
 * Keeps openapi-fetch middleware headers in sync with NextAuth session + tenant.
 * After tenant select, exchanges the Keycloak token for a tenant-session JWT
 * so payment-service get_current_tenant sees tenant_id in the access token.
 * A selected tenant never falls back to the raw OIDC token on the snapshot.
 * Portal humans do not skip this hop with a pasted API key or M2M JWT.
 */
export function EdgeAuthSync({ children }: { children?: ReactNode }) {
  return publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true" ? <ConfiguredScopeSync>{children}</ConfiguredScopeSync> : <LegacyEdgeAuthSync>{children}</LegacyEdgeAuthSync>;
}

function LegacyEdgeAuthSync({ children }: { children?: ReactNode }) {
  const { data: session, status } = useSession();
  const retired = usePortalAccountRetired(session?.accountSubject);
  const { tenantId } = useTenant();
  const queryClient = useQueryClient();
  const certificationAccountId=certificationAccount(session);
  useEffect(()=>{
    if(status==="unauthenticated"){clearCertificationIntents();return;}
    // Do not clear state during scheduled tenant-token renewal or OIDC loading.
    const scope=certificationScope(tenantId,certificationAccountId);
    if(status==="authenticated"&&scope)loadCertificationIntents(scope);
  },[status,tenantId,certificationAccountId]);
  const [scopedToken, setScopedToken] = useState<string | null>(null);
  const [scopedFor, setScopedFor] = useState<string | null>(null);
  const [scopedSource, setScopedSource] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [renewAt, setRenewAt] = useState<number | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const lastRejectionRecovery = useRef<{ tenant: string | null; at: number } | null>(null);
  useEffect(() => {
    if (!renewAt) return;
    const timer = setTimeout(() => {
      setScopedToken(null);
      setScopedFor(null);
      setRefreshTick(tick => tick + 1);
    }, Math.max(1000, renewAt - Date.now()));
    return () => clearTimeout(timer);
  }, [renewAt]);

  useEffect(() => {
    const recover = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!scopedToken || detail?.accessToken !== scopedToken || detail?.tenantId !== tenantId) return;
      const previous = lastRejectionRecovery.current;
      if (previous?.tenant === tenantId && Date.now() - previous.at < 60_000) {
        setSwitchError("The service rejected the renewed tenant session. Retry in a minute.");
        return;
      }
      lastRejectionRecovery.current = { tenant: tenantId, at: Date.now() };
      setScopedToken(null);
      setScopedFor(null);
      setRenewAt(null);
      setRefreshTick(tick => tick + 1);
    };
    window.addEventListener("portal:refresh-tenant", recover);
    return () => window.removeEventListener("portal:refresh-tenant", recover);
  }, [scopedToken, tenantId]);

  const sourceToken =
    !retired && status !== "unauthenticated" && session?.authError !== "SignInRequired"
      ? (session?.accessToken ?? null) : null;

  useEffect(() => {
    if (!tenantId || !sourceToken) {
      setScopedToken(null);
      setScopedFor(null);
      setScopedSource(null);
      setRenewAt(null);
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
        const r = await serviceFetch("gateway", nightlySessionUrl(`${getGatewayBaseUrl()}/auth/switch-tenant`,session?.nightly_run), {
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
          if (r.status === 401) window.dispatchEvent(new Event("portal:reauthenticate"));
          setScopedToken(null);
          setScopedFor(null);
          setScopedSource(null);
          setRenewAt(r.status >= 500 || r.status === 429 ? Date.now() + 30_000 : null);
          setSwitchError(switchTenantMessage(r.status, body));
          setSwitching(false);
          return;
        }
        const body = (await r.json()) as { access_token?: string; expires_in?: number };
        if (controller.signal.aborted) return;
        if (body.access_token) {
          setRenewAt(Date.now() + Math.max(1000, (
            typeof body.expires_in === "number" && Number.isFinite(body.expires_in) && body.expires_in > 0
              ? body.expires_in * 1000 : 60_000
          ) - 30_000));
          setScopedToken(body.access_token);
          setScopedFor(tenant);
          setScopedSource(source);
          setSwitchError(null);
        } else {
          setScopedToken(null);
          setScopedFor(null);
          setScopedSource(null);
          setRenewAt(null);
          setSwitchError("switch-tenant: missing access_token");
        }
        setSwitching(false);
      } catch {
        if (controller.signal.aborted) return;
        setScopedToken(null);
        setScopedFor(null);
        setScopedSource(null);
        setRenewAt(Date.now() + 30_000);
        setSwitchError("Could not connect to Hypermesh. Retrying automatically.");
        setSwitching(false);
      }
    })();
    return () => controller.abort();
  }, [sourceToken, tenantId, scopedFor, scopedSource, scopedToken, refreshTick]);

  const tokenKind: EdgeTokenKind = useMemo(() => {
    if (tenantId && sourceToken && scopedSource === sourceToken && scopedFor === tenantId && scopedToken) {
      return "tenant_session";
    }
    if (tenantId) return "none";
    if (sourceToken) return "oidc";
    return "none";
  }, [scopedFor, scopedSource, scopedToken, sourceToken, tenantId]);

  useLayoutEffect(() => {
    if (tenantId && sourceToken && scopedSource === sourceToken && scopedFor === tenantId && scopedToken) {
      setGatewayAuthSnapshot({
        mode: "oidc",
        accessToken: scopedToken,
        apiKey: null,
        tenantId,
        tokenKind: "tenant_session",
      });
      return;
    }
    if (tenantId) {
      setGatewayAuthSnapshot({
        mode: "oidc",
        accessToken: null,
        apiKey: null,
        tenantId,
        tokenKind: "none",
      });
      return;
    }
    setGatewayAuthSnapshot({
      mode: "oidc",
      accessToken: sourceToken,
      apiKey: null,
      tenantId: null,
      tokenKind: sourceToken ? "oidc" : "none",
    });
  }, [scopedFor, scopedSource, scopedToken, sourceToken, tenantId]);

  useEffect(() => {
    if (tokenKind === "tenant_session") void queryClient.invalidateQueries({ predicate: query => query.queryKey[0] !== "enrollment-marketplace" });
  }, [tokenKind, scopedToken, queryClient]);

  return (
    <TenantSessionProvider
      value={{
        tokenKind,
        accessToken: tokenKind === "tenant_session" ? scopedToken : null,
        switchError,
        switching,
        refresh: () => {
          setScopedToken(null);
          setScopedFor(null);
          setRefreshTick(tick => tick + 1);
        },
      }}
    >
      {children ?? null}
    </TenantSessionProvider>
  );
}
