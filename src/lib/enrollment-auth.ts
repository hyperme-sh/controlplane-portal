import { getGatewayBaseUrl } from "@/lib/edge-openapi";

/** Same prefix EdgeAuthSync uses for POST /auth/switch-tenant. */
export function enrollmentAuthUrl(path: string): string {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${getGatewayBaseUrl()}/auth${suffix}`;
}

export type EnrollmentGrantResponse = {
  granted: string[];
  refused: string[];
  device_enrolled: boolean;
  renter: Record<string, unknown> | null;
  host: Record<string, unknown> | null;
  org_admin: Record<string, unknown> | null;
};

export function authRouteError(status: number, body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const rec = body as { error?: unknown; detail?: unknown };
    if (typeof rec.error === "string" && rec.error.trim()) return rec.error;
    if (typeof rec.detail === "string" && rec.detail.trim()) return rec.detail;
  }
  return `${fallback}: ${status}`;
}

async function postAuthJson<T>(
  path: string,
  oidcAccessToken: string,
  body: Record<string, unknown>
): Promise<T> {
  const r = await fetch(enrollmentAuthUrl(path), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${oidcAccessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  let parsed: unknown = null;
  try {
    parsed = await r.json();
  } catch {
    parsed = null;
  }
  if (!r.ok) {
    throw new Error(authRouteError(r.status, parsed, path));
  }
  return parsed as T;
}

/**
 * POST /auth/enrollment/grant. Same OIDC bearer.
 * Without held_roles the service can return existing roles instead of renter.
 * Request renter explicitly. Include host only when the person adds host.
 * Never send org_admin. Do not send X-Tenant-ID: a mismatch with tenant_id
 * 403s, and the route defaults the marketplace tenant.
 */
export function grantEnrollment(
  oidcAccessToken: string,
  tenantId?: string,
  heldRoles?: string[]
): Promise<EnrollmentGrantResponse> {
  const body: Record<string, unknown> = {};
  if (tenantId) body.tenant_id = tenantId;
  if (heldRoles && heldRoles.length > 0) body.held_roles = heldRoles;
  return postAuthJson<EnrollmentGrantResponse>(
    "/enrollment/grant",
    oidcAccessToken,
    body
  );
}
