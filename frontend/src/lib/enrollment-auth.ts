import { getGatewayBaseUrl } from "@/lib/gateway-openapi";

/** Same prefix GatewayAuthSync uses for POST /auth/switch-tenant. */
export function enrollmentAuthUrl(path: string): string {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${getGatewayBaseUrl()}/auth${suffix}`;
}

export type SiweNonceResponse = {
  nonce: string;
  issued_at: string;
  domain: string;
  uri: string;
  statement: string;
  version: string;
  chain_id: number;
  message: string;
};

export type WalletBindingResponse = {
  keycloak_sub: string;
  email: string | null;
  wallet_address: string;
  bound: boolean;
};

export type EnrollmentGrantResponse = {
  granted: string[];
  refused: string[];
  wallet_address: string | null;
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

/** POST /auth/siwe/nonce. Bearer is the Keycloak OIDC access token. */
export function requestSiweNonce(
  oidcAccessToken: string,
  address: string,
  chainId: number
): Promise<SiweNonceResponse> {
  return postAuthJson<SiweNonceResponse>("/siwe/nonce", oidcAccessToken, {
    address,
    chain_id: chainId,
  });
}

/** POST /auth/siwe/bind. Same OIDC bearer. Does not invent bound:true. */
export function bindSiweWallet(
  oidcAccessToken: string,
  message: string,
  signature: string
): Promise<WalletBindingResponse> {
  return postAuthJson<WalletBindingResponse>("/siwe/bind", oidcAccessToken, {
    message,
    signature,
  });
}

/**
 * POST /auth/enrollment/grant. Same OIDC bearer.
 * tenant_id and held_roles are optional on the route. Omit held_roles to
 * grant renter. Send ["renter","host"] only when the person adds host.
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
