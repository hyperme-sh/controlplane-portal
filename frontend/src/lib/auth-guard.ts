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
