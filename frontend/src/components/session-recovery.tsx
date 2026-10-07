"use client";

import { signIn, useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

const retryKey = "portal-signin-retry-at";

/** One recovery owner for all dashboard routes, including deep approval links. */
export function SessionRecovery({ children }: { children?: ReactNode }) {
  const { data: session, status, update } = useSession();
  const hasAccessToken = Boolean(session?.accessToken);
  const pathname = usePathname();
  const protectedRoute = pathname?.startsWith("/dashboard") || pathname?.startsWith("/operator");
  const [attempt, setAttempt] = useState(0);
  const localRetryAt = useRef(0);
  const [rejected, setRejected] = useState(false);
  useEffect(() => {
    const recover = () => setRejected(true);
    window.addEventListener("portal:reauthenticate", recover);
    return () => window.removeEventListener("portal:reauthenticate", recover);
  }, []);
  const needsLogin = rejected || status === "unauthenticated" || session?.authError === "SignInRequired";
  useEffect(() => {
    if (!protectedRoute || status === "loading") return;
    if (!needsLogin) {
      if (session?.authError !== "RefreshUnavailable") return;
      const timer = setTimeout(() => { void update().catch(() => { /* session polling will retry */ }); setAttempt(n => n + 1); }, 30_000);
      return () => clearTimeout(timer);
    }
    let retryAt = localRetryAt.current;
    try { retryAt = Math.max(retryAt, Number(sessionStorage.getItem(retryKey)) || 0); } catch { /* storage may be unavailable */ }
    // Persist the cooldown across redirects so a broken provider cannot create a redirect loop.
    const timer = setTimeout(() => {
      localRetryAt.current = Date.now() + 60_000;
      try { sessionStorage.setItem(retryKey, String(localRetryAt.current)); } catch { /* still recover */ }
      void signIn("keycloak", { redirectTo: window.location.pathname + window.location.search + window.location.hash })
        .catch(() => { /* retry after the cooldown */ })
        .finally(() => setAttempt(n => n + 1));
    }, Math.min(60_000, Math.max(0, retryAt - Date.now())));
    return () => clearTimeout(timer);
  }, [pathname, protectedRoute, status, needsLogin, session?.authError, update, attempt]);
  return protectedRoute && ((status === "loading" && !hasAccessToken) || needsLogin || (session?.authError === "RefreshUnavailable" && !session.accessToken))
    ? <p role="status">Reconnecting your account…</p> : <>{children}</>;
}
