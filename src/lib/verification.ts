import { getEdgeAuthSnapshot, getGatewayBaseUrl } from "@/lib/edge-openapi";

export type VerificationStatus = {
  purpose: "onboarding";
  policy_version: "onboarding-contact-v1";
  decision: "allow" | "review" | "deny" | "unavailable";
  email_status: "verified" | "required";
  phone_status: "verified" | "required";
  phone_available: boolean;
  expires_at: number;
};

export async function verificationRequest<T>(original: string | undefined, path: string, body?: unknown, key?: string): Promise<T> {
  const scope = getEdgeAuthSnapshot();
  if (!original || !scope.accessToken || !scope.tenantId || scope.mode !== "oidc" || scope.tokenKind !== "tenant_session") throw new Error("Sign in and select a tenant to verify your contact details.");
  const response = await fetch(`${getGatewayBaseUrl()}/api/v1/verification/${path}`, {
    method: body === undefined ? "GET" : "POST", cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${scope.accessToken}`, "X-Tenant-ID": scope.tenantId,
      "X-Auth-Session-Token": original, "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const current = getEdgeAuthSnapshot();
  if (current.accessToken !== scope.accessToken || current.tenantId !== scope.tenantId || current.tokenKind !== "tenant_session" || current.mode !== "oidc") throw new Error("Your session changed. Refresh verification.");
  if (!response.ok) throw new Error(response.status === 429 ? "Too many attempts. Please wait before trying again." : response.status === 400 ? "The code is invalid or expired." : response.status === 403 ? "Sign in again to verify your account." : "Verification is unavailable. Please try again later.");
  return response.json();
}
