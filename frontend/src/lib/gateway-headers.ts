/**
 * Compose gateway auth headers: Bearer (OIDC / tenant-session) or API key + tenant.
 * Portal humans use Bearer tenant-session only. API key mode is not a portal
 * login or checkout door — do not paste keys into sessionStorage.
 */

export type GatewayAuthMode = "oidc" | "api_key" | "client_credentials";

export type GatewayHeaderInput = {
  mode: GatewayAuthMode;
  accessToken?: string | null;
  apiKey?: string | null;
  tenantId: string | null;
};

export function buildGatewayHeaders(input: GatewayHeaderInput): HeadersInit {
  const h: Record<string, string> = {};
  if (input.tenantId) {
    h["X-Tenant-ID"] = input.tenantId;
  }
  if (input.mode === "api_key" && input.apiKey?.trim()) {
    h["X-Api-Key"] = input.apiKey.trim();
    return h;
  }
  if (input.accessToken) {
    h.Authorization = `Bearer ${input.accessToken}`;
  }
  return h;
}
