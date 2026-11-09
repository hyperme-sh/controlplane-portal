import { serviceFetch } from "@/lib/service-connectivity";
import { getEdgeAuthSnapshot, getGatewayBaseUrl } from "@/lib/edge-openapi";

export type VerificationChallenge = { challenge_id: string; expires_at: number };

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
  const response = await serviceFetch("gateway", `${getGatewayBaseUrl()}/api/v1/verification/${path}`, {
    method: body === undefined ? "GET" : "POST", cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${scope.accessToken}`, "X-Tenant-ID": scope.tenantId,
      "X-Auth-Session-Token": original, "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = response.ok ? await response.json() : undefined;
  const current = getEdgeAuthSnapshot();
  if (current.accessToken !== scope.accessToken || current.tenantId !== scope.tenantId || current.tokenKind !== "tenant_session" || current.mode !== "oidc") throw new Error("Your session changed. Refresh verification.");
  if (!response.ok) throw new Error(response.status === 429 ? "Too many attempts. Please wait before trying again." : response.status === 400 ? "The code is invalid or expired." : response.status === 403 ? "Sign in again to verify your account." : "Verification is unavailable. Please try again later.");
  if (path === "onboarding" || path === "onboarding/assess") {
    const now = Date.now() / 1000;
    if (!data || data.purpose !== "onboarding" || data.policy_version !== "onboarding-contact-v1"
      || !["allow", "review", "deny", "unavailable"].includes(data.decision)
      || !["verified", "required"].includes(data.email_status)
      || !["verified", "required"].includes(data.phone_status)
      || typeof data.phone_available !== "boolean"
      || !Number.isInteger(data.expires_at) || data.expires_at <= now || data.expires_at > now + 300
      || (data.decision === "allow" && (data.email_status !== "verified" || data.phone_status !== "verified"))) {
      throw new Error("Verification is unavailable. Please try again later.");
    }
  }
  if (path === "challenges" && (!data
    || typeof data.challenge_id !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.challenge_id)
    || !Number.isInteger(data.expires_at) || data.expires_at <= Date.now() / 1000
    || data.expires_at > Date.now() / 1000 + 600)) {
    throw new Error("Verification is unavailable. Please try again later.");
  }
  return data;
}
