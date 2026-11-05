/**
 * Permanent portal redirects and the agent/backend URLs that must stay put.
 * Host page files stay under /dashboard/hypermesh/host/* in this change; later
 * route moves update destinations here without changing printed agent URLs.
 */

export type PortalRedirect = {
  source: string;
  destination: string;
  permanent: true;
};

/** next.config redirects(). Sources are legacy or moved paths. */
export const PERMANENT_PORTAL_REDIRECTS: readonly PortalRedirect[] = [
  {
    source: "/dashboard/hypermesh/aiuditor",
    destination: "/dashboard/aiuditor",
    permanent: true,
  },
  {
    source: "/dashboard/hypermesh/aiuditor/:path*",
    destination: "/dashboard/aiuditor/:path*",
    permanent: true,
  },
  // Former Stripe card Checkout success page (leases are USDC now).
  {
    source: "/dashboard/hypermesh/renter/checkout/return",
    destination: "/dashboard/hypermesh/renter/leases",
    permanent: true,
  },
];

/**
 * Paths the host agent prints, enroll handoff uses, and Stripe returns to.
 * Middleware aliases and next.config redirects must leave these alone.
 */
export const STABLE_AGENT_AND_RETURN_PATHS = [
  "/dashboard/hypermesh/host/approve/request-id",
  "/dashboard/hypermesh/host/connect/request-id",
  "/dashboard/hypermesh/enroll",
  "/dashboard/hypermesh/host/payouts/return",
  "/dashboard/hypermesh/host/payouts/refresh",
] as const;

/** Match a pathname against a next.config-style source pattern. */
export function matchRedirectSource(source: string, pathname: string): Record<string, string> | null {
  const sourceParts = source.split("/");
  const pathParts = pathname.split("/");
  const params: Record<string, string> = {};
  for (let i = 0; i < sourceParts.length; i += 1) {
    const part = sourceParts[i];
    if (part.startsWith(":") && part.endsWith("*")) {
      const name = part.slice(1, -1);
      params[name] = pathParts.slice(i).join("/");
      return params;
    }
    if (i >= pathParts.length) return null;
    if (part.startsWith(":")) {
      params[part.slice(1)] = pathParts[i];
      continue;
    }
    if (part !== pathParts[i]) return null;
  }
  if (sourceParts.length !== pathParts.length) return null;
  return params;
}

export function applyRedirectDestination(destination: string, params: Record<string, string>): string {
  return destination.replace(/:([A-Za-z][A-Za-z0-9]*)\*?/g, (_, name: string) => params[name] ?? "");
}

/** Resolve a permanent redirect for a pathname, or null when the path stays put. */
export function permanentRedirectFor(pathname: string): string | null {
  const normalized = pathname.replace(/\/$/, "") || "/";
  for (const rule of PERMANENT_PORTAL_REDIRECTS) {
    const params = matchRedirectSource(rule.source, normalized);
    if (!params) continue;
    return applyRedirectDestination(rule.destination, params);
  }
  return null;
}
