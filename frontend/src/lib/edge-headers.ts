/**
 * Compose control-plane edge auth headers: Bearer (OIDC / tenant-session) or API key + tenant.
 * Portal humans use Bearer tenant-session only. API key mode is not a portal
 * login or checkout door — do not paste keys into sessionStorage.
 */

export type EdgeAuthMode = "oidc" | "api_key" | "client_credentials";

export type EdgeHeaderInput = {
  mode: EdgeAuthMode;
  accessToken?: string | null;
  apiKey?: string | null;
  tenantId: string | null;
};

export function buildEdgeHeaders(input: EdgeHeaderInput): HeadersInit {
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
