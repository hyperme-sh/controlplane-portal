"use client";

import { signIn, useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

const retryKey = "portal-signin-retry-at";

function currentReturnUrl(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}

/** One recovery owner for all dashboard routes, including deep approval links. */
export function SessionRecovery({ children }: { children?: ReactNode }) {
  const { data: session, status, update } = useSession();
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
  const tokenRejected = rejectedToken !== null && rejectedToken === presentedToken;
  const needsLogin = tokenRejected || status === "unauthenticated" || session?.authError === "SignInRequired";
  const refreshBlocked = session?.authError === "RefreshUnavailable" && !session?.accessToken;
  useEffect(() => {
    if (!protectedRoute || status === "loading") return;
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
  }, [pathname, protectedRoute, status, needsLogin, tokenRejected, refreshBlocked, presentedToken, session?.authError, update, attempt]);
  const blocked = protectedRoute && ((status === "loading" && !hasAccessToken) || needsLogin || refreshBlocked);
  if (!blocked) return <>{children}</>;
  const actionable = needsLogin || refreshBlocked;
  return (
    <div role="status">
      <p>Reconnecting your account…</p>
      {actionable ? (
        <button type="button" onClick={() => { void signIn("keycloak", { redirectTo: currentReturnUrl() }).catch(() => { /* the status stays until navigation */ }); }}>
          Sign in
        </button>
      ) : null}
    </div>
  );
}
