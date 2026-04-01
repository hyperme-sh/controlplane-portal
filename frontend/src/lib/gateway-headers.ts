/**
 * Compose gateway auth headers: Bearer (OIDC) or API key + tenant.
 * API key mode omits Bearer when a key is present (gateway validates X-Api-Key).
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
