/**
 * Pure helpers for route protection (unit-testable without Edge runtime).
 */

export function isProtectedDashboardPath(pathname: string): boolean {
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
}

export function shouldRedirectToLogin(pathname: string, isLoggedIn: boolean): boolean {
  return !isLoggedIn && isProtectedDashboardPath(pathname);
}
