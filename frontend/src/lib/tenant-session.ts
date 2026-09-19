import type { GatewayAuthSnapshot } from "@/lib/gateway-openapi";

export const CHECKOUT_NEEDS_TENANT_SESSION =
  "Checkout needs a tenant-session JWT from POST /auth/switch-tenant.";

/** Payment-service get_current_tenant rejects a raw Keycloak OIDC token. */
export function checkoutMayStart(snap: GatewayAuthSnapshot): boolean {
  return snap.tokenKind === "tenant_session" && Boolean(snap.accessToken);
}
