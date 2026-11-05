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

/** Host home and its descendants require host membership. Query values are not routes. */
export function isHypermeshHostDestination(path: string): boolean {
  const pathname = path.split(/[?#]/, 1)[0];
  return pathname === "/dashboard/hypermesh/host" || pathname.startsWith("/dashboard/hypermesh/host/");
}

/**
 * A logged-out visit to Hypermesh joins first. Host paths join as a host.
 * The original path comes back as `next` after the membership exists.
 */
export function hypermeshJoinTarget(pathname: string, search = ""): string {
  const query = search ? (search.startsWith("?") ? search : `?${search}`) : "";
  if (pathname === "/dashboard/hypermesh/enroll") {
    return `${pathname}${query}`;
  }
  const role = isHypermeshHostDestination(pathname) ? "host" : "renter";
  const next = encodeURIComponent(`${pathname}${query}`);
  return `/dashboard/hypermesh/enroll?as=${role}&next=${next}`;
}

export function loginCallbackUrl(pathname: string, search = ""): string {
  const query = search ? (search.startsWith("?") ? search : `?${search}`) : "";
  const target = pathname.startsWith("/dashboard/hypermesh")
    ? hypermeshJoinTarget(pathname, query)
    : `${pathname}${query}`;
  return `/login?callbackUrl=${encodeURIComponent(safeCallbackUrl(target))}`;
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

/**
 * Same-origin Hypermesh continuation after enroll. Rejects enroll itself so a
 * completed join cannot bounce back into the join form.
 */
export function safeHypermeshNext(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/dashboard/hypermesh/") || raw.startsWith("//")) {
    return null;
  }
  if (raw.includes("\\") || raw.startsWith("/dashboard/hypermesh/enroll")) {
    return null;
  }
  return raw;
}
