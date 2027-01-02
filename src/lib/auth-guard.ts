/**
 * Pure helpers for route protection (unit-testable without Edge runtime).
 */

export function isProtectedDashboardPath(pathname: string): boolean {
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
}

export function shouldRedirectToLogin(pathname: string, isLoggedIn: boolean): boolean {
  return !isLoggedIn && (
    isProtectedDashboardPath(pathname) || pathname === "/operator" || pathname.startsWith("/operator/")
  );
}

function hasCallbackControl(value: string): boolean {
  return Array.from(value).some(character => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

/** Return a canonical path that remains same-origin when resolved by a caller. */
export function safeCallbackUrl(raw: string | null | undefined): string {
  const fallback = "/dashboard";
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || hasCallbackControl(raw)) {
    return fallback;
  }
  try {
    const base = "https://callback.invalid";
    const resolved = new URL(raw, base);
    const path = decodeURIComponent(resolved.pathname);
    // URL parsing normalizes dot segments; decoded controls/separators must
    // not turn the returned relative path into a new authority on reuse.
    if (resolved.origin !== base || !path.startsWith("/") || path.startsWith("//") || path.includes("\\") || hasCallbackControl(path)) {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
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

function isHostInstallationHandoff(pathname: string): boolean {
  return /^\/dashboard\/hypermesh\/host\/(connect|approve)\/[^/]+\/?$/.test(pathname);
}

export function loginCallbackUrl(pathname: string, search = ""): string {
  const query = search ? (search.startsWith("?") ? search : `?${search}`) : "";
  const target = pathname.startsWith("/dashboard/hypermesh") && !isHostInstallationHandoff(pathname)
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
  if (!raw) return null;
  const pathname = raw.split(/[?#]/, 1)[0];
  if (pathname !== "/dashboard/hypermesh" && !pathname.startsWith("/dashboard/hypermesh/")) {
    return null;
  }
  if (raw.includes("\\") || raw.startsWith("/dashboard/hypermesh/enroll")) {
    return null;
  }
  return raw;
}
