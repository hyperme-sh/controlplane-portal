/**
 * Pure helpers for route protection (unit-testable without Edge runtime).
 */

export function isProtectedDashboardPath(pathname: string): boolean {
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
}

export function shouldRedirectToLogin(pathname: string, isLoggedIn: boolean): boolean {
  return !isLoggedIn && isProtectedDashboardPath(pathname);
}

/** Same-origin path only. Rejects absolute and protocol-relative URLs. */
export function safeCallbackUrl(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/dashboard";
  }
  return raw;
}

export function loginCallbackUrl(pathname: string): string {
  return `/login?callbackUrl=${encodeURIComponent(safeCallbackUrl(pathname))}`;
}

/**
 * One sign-in screen. A logged-in visit continues. A failed attempt stays
 * here so it can be retried. Everyone else goes straight to the provider.
 */
export function loginHandoff(input: {
  isLoggedIn: boolean;
  callbackUrl?: string | null;
  error?: string | null;
}): { kind: "callback" | "provider" | "failed"; url: string } {
  const url = safeCallbackUrl(input.callbackUrl);
  if (input.isLoggedIn) {
    return { kind: "callback", url };
  }
  if (input.error) {
    return { kind: "failed", url };
  }
  return { kind: "provider", url };
}
