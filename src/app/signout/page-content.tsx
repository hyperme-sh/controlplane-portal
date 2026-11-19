"use client";
import { publicSetting } from "@/lib/public-runtime-config";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { endPortalSession } from "@/lib/portal-signout";
import { useQueryClient } from "@tanstack/react-query";
import { useTenantSession } from "@/components/tenant-session-context";
import { endConnectIssuerSession } from "@/lib/connect-access";
import { TENANT_STORAGE_KEY, useTenant, validTenantId } from "@/lib/tenant-context";

function tenantExchangePending(tokenKind: string, switching: boolean, switchError: string | null) {
  // Logout terminates the issuer session without acquiring fresh protected access.
  if (publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true") return false;
  if (switching) return true;
  if (typeof window === "undefined") return false;
  const stored = window.localStorage.getItem(TENANT_STORAGE_KEY);
  if (!validTenantId(stored) || switchError || tokenKind === "tenant_session" || tokenKind === "api_key") return false;
  return true;
}

const SESSION_READ_BUDGET_MS = 10_000;

export default function SignOutPage() {
  const started = useRef(false);
  const [state, setState] = useState("pending");
  const [sessionReadExpired, setSessionReadExpired] = useState(false);
  const client = useQueryClient();
  const { tenantId, setTenantId } = useTenant();
  const { accessToken: tenantAccess, tokenKind, switching, switchError } = useTenantSession();
  const { data: session, status: sessionStatus } = useSession();
  useEffect(() => {
    if (sessionStatus !== "loading" || started.current) return;
    const timeout = window.setTimeout(() => setSessionReadExpired(true), SESSION_READ_BUDGET_MS);
    return () => window.clearTimeout(timeout);
  }, [sessionStatus]);
  useEffect(() => {
    // The session read may stall in provider refresh. Cookie removal uses its
    // own CSRF-protected request and does not need the refreshed access token.
    if (started.current || (sessionStatus === "loading" && !sessionReadExpired)) return;
    const original = session?.accessToken;
    // A failed refresh may leave the local session without a usable credential.
    // Neither a rejected refresh nor a provider outage should prevent local logout.
    if (original && tenantExchangePending(tokenKind, switching, switchError)) return;
    started.current = true;
    const audit = original && tokenKind === "tenant_session" && tenantAccess && validTenantId(tenantId)
      ? { tenant: tenantId, bearer: tenantAccess }
      : undefined;
    void (async () => {
      try {
        if (original) await (audit ? endConnectIssuerSession(original, audit) : endConnectIssuerSession(original));
      } catch {
        // Non-hosts and disabled/unavailable embedded access still sign out.
        // Native grants keep their expiry fences; never claim token revocation.
      }
      await endPortalSession();
    })().then(() => {
      setTenantId(null);
      client.clear();
      // Complete local logout even while the identity provider is unavailable.
      window.location.assign(session?.authError === "RefreshUnavailable" && !original
        ? "/signed-out?provider=unavailable"
        : "/signout/keycloak");
    }).catch(() => setState("failed"));
  }, [client, setTenantId, tenantId, tenantAccess, tokenKind, switching, switchError, session, sessionStatus, sessionReadExpired]);
  return <main className="mx-auto max-w-lg space-y-4 p-8">
    <h1 className="text-2xl font-semibold">Signing out</h1>
    {state === "pending" && <p role="status">Ending your portal and Keycloak sessions…</p>}
    {state === "failed" && <p role="alert">Sign-out could not complete. Reload this page to try again.</p>}
  </main>;
}
