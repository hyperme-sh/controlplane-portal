"use client";

import { useAccountClosureSuspended } from "@/components/account-closure-logout";
import { signIn, useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { nextAccessTokenRefreshDelay } from "@/lib/access-token-refresh";

const retryKey = "portal-signin-retry-at";
const unchangedRefreshRetryMs = 5_000;

function currentReturnUrl(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}

/** One recovery owner for all dashboard routes, including deep approval links. */
export function SessionRecovery({ children }: { children?: ReactNode }) {
  const { data: session, status, update } = useSession();
  const closureSuspended = useAccountClosureSuspended();
  const hasAccessToken = Boolean(session?.accessToken);
  const pathname = usePathname();
  const protectedRoute = pathname?.startsWith("/dashboard") || pathname?.startsWith("/operator");
  const [attempt, setAttempt] = useState(0);
  const localRetryAt = useRef(0);
  const attemptedRefreshFor = useRef<string | null>(null);
  const [rejectedToken, setRejectedToken] = useState<string | null>(null);
  useEffect(() => {
    const recover = () => setRejectedToken(session?.accessToken ?? "");
    window.addEventListener("portal:reauthenticate", recover);
    return () => window.removeEventListener("portal:reauthenticate", recover);
  }, [session?.accessToken]);
  const presentedToken = session?.accessToken ?? "";
  const expiresAt = typeof session?.accessTokenExpiresAt === "number" ? session.accessTokenExpiresAt : undefined;
  const leadMs = typeof expiresAt === "number" && typeof session?.accessTokenRefreshAt === "number"
    ? Math.max(0, expiresAt - session.accessTokenRefreshAt) : 60_000;
  const tokenRejected = rejectedToken !== null && rejectedToken === presentedToken;
  const refreshBlocked = session?.authError === "RefreshUnavailable" && !hasAccessToken;
  const needsLogin = tokenRejected || status === "unauthenticated" || session?.authError === "SignInRequired" ||
    (status === "authenticated" && !hasAccessToken && !refreshBlocked);
  const updateRef = useRef(update);
  updateRef.current = update;
  const refreshInFlight = useRef(false);
  const triedExpiry = useRef<number | null>(null);
  const [visible, setVisible] = useState(false);
  const [renewals, setRenewals] = useState(0);
  useEffect(() => {
    if (closureSuspended) return;
    const onChange = () => {
      const shown = document.visibilityState !== "hidden";
      setVisible(shown);
      if (!shown || refreshInFlight.current || typeof expiresAt !== "number") return;
      if (session?.authError === "SignInRequired" || tokenRejected || !presentedToken) return;
      if (nextAccessTokenRefreshDelay(expiresAt, Date.now(), leadMs) > 0) return;
      setRenewals(n => n + 1);
    };
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [closureSuspended, expiresAt, leadMs, presentedToken, session?.authError, tokenRejected]);
  useEffect(() => {
    if (closureSuspended || typeof expiresAt !== "number" || !presentedToken || !visible) return;
    if (session?.authError === "SignInRequired" || tokenRejected || status === "unauthenticated") return;
    let delay = nextAccessTokenRefreshDelay(expiresAt, Date.now(), leadMs);
    if (delay === 0 && triedExpiry.current === expiresAt) delay = unchangedRefreshRetryMs;
    const dueExpiry = expiresAt;
    const timer = window.setTimeout(() => {
      if (refreshInFlight.current) return;
      if (nextAccessTokenRefreshDelay(dueExpiry, Date.now(), leadMs) > 0) return;
      triedExpiry.current = dueExpiry;
      refreshInFlight.current = true;
      void updateRef.current().catch(() => { /* the next lead window or resume retries */ }).finally(() => {
        refreshInFlight.current = false;
        setRenewals(n => n + 1);
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [closureSuspended, expiresAt, leadMs, presentedToken, renewals, session?.authError, status, tokenRejected, visible]);
  useEffect(() => {
    if (closureSuspended || !protectedRoute || status === "loading") return;
    if (!needsLogin) {
      attemptedRefreshFor.current = null;
      if (!refreshBlocked) return;
      const timer = setTimeout(() => { void update().catch(() => { /* session polling will retry */ }); setAttempt(n => n + 1); }, 30_000);
      return () => clearTimeout(timer);
    }
    // An API 401 can be an expired access token. Renew once before starting a new login.
    if (tokenRejected && status === "authenticated" && session?.authError !== "SignInRequired" && attemptedRefreshFor.current !== presentedToken) {
      attemptedRefreshFor.current = presentedToken;
      void update().catch(() => { /* fall through to sign-in */ }).finally(() => setAttempt(n => n + 1));
      return;
    }
    let retryAt = localRetryAt.current;
    try { retryAt = Math.max(retryAt, Number(sessionStorage.getItem(retryKey)) || 0); } catch { /* storage may be unavailable */ }
    // Persist the cooldown across redirects so a broken provider cannot create a redirect loop.
    const timer = setTimeout(() => {
      localRetryAt.current = Date.now() + 60_000;
      try { sessionStorage.setItem(retryKey, String(localRetryAt.current)); } catch { /* still recover */ }
      void signIn("keycloak", { redirectTo: currentReturnUrl() })
        .catch(() => { /* retry after the cooldown */ })
        .finally(() => setAttempt(n => n + 1));
    }, Math.min(60_000, Math.max(0, retryAt - Date.now())));
    return () => clearTimeout(timer);
  }, [closureSuspended, pathname, protectedRoute, status, needsLogin, tokenRejected, refreshBlocked, presentedToken, session?.authError, update, attempt]);
  const blocked = !closureSuspended && protectedRoute && ((status === "loading" && !hasAccessToken) || needsLogin || refreshBlocked);
  if (!blocked) return <>{children}</>;
  const actionable = needsLogin;
  return (
    <div role="status">
      <p>Reconnecting your account…</p>
      {actionable ? (
        <button type="button" onClick={() => { void signIn("keycloak", { redirectTo: currentReturnUrl() }).catch(() => { /* the status stays until navigation */ }); }}>Sign in</button>
      ) : null}
    </div>
  );
}
