import { serviceFetch } from "@/lib/service-connectivity";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { getPaymentServiceBaseUrl } from "@/lib/service-urls";

export function connectScope(tenant: string | null, original: string | undefined) {
  const scope = getEdgeAuthSnapshot();
  if (!tenant || !original || scope.mode !== "oidc" || scope.tokenKind !== "tenant_session" || scope.tenantId !== tenant || !scope.accessToken) throw new Error("Authenticated host session required.");
  return { tenant, original, bearer: scope.accessToken };
}
export type ConnectScope = ReturnType<typeof connectScope>;

// Issuer verification allows five seconds. Payment then commits the fence and,
// when a tenant session is present, may spend two more five-second owner checks.
const ISSUER_END_BUDGET_MS = 20_000;

export function requireConnectScope(scope: ConnectScope) {
  const current = getEdgeAuthSnapshot();
  if (current.mode !== "oidc" || current.tokenKind !== "tenant_session" || current.tenantId !== scope.tenant || current.accessToken !== scope.bearer) throw new Error("Your host session changed. Reopen payout setup.");
}

export async function endConnectIssuerSession(original: string, audit?: { tenant: string; bearer: string }) {
  if (!original) throw new Error("Authenticated host session required.");
  const headers: Record<string, string> = {
    "X-Auth-Session-Token": original,
    "Content-Type": "application/json",
  };
  if (audit) {
    headers.Authorization = `Bearer ${audit.bearer}`;
    headers["X-Tenant-ID"] = audit.tenant;
  }
  const response = await serviceFetch("payment", `${getPaymentServiceBaseUrl()}/api/v1/payments/connect/access-session/end`, {
    method: "POST",
    signal: AbortSignal.timeout(ISSUER_END_BUDGET_MS),
    cache: "no-store",
    redirect: "error",
    headers,
  });
  if (!response.ok) throw new Error(response.status === 403 ? "Verify your identity again to change payout details." : "Payout access is unavailable or a prior change is still fenced. Please retry later.");
  return response.json();
}

export async function connectAccessRequest(scope: ConnectScope, path: "access-status" | "native-readiness?summary=true" | "account-session" | "access-session/end" | "access-policy/activate" | "access-bank" | "access-bank-approval", body?: { purpose: "onboarding" | "maintenance"; grant_id?: string; reuse_stripe_details?: true } | {approval_id: string; bank_id: string} | Record<string, never>) {
  requireConnectScope(scope);
  const response = await serviceFetch("payment", `${getPaymentServiceBaseUrl()}/api/v1/payments/connect/${path}`, {
    method: body || path === "access-session/end" ? "POST" : "GET",
    // Issuance has sequential authority/provider budgets and native expiry.
    ...(path === "access-status" ? { signal: AbortSignal.timeout(5000) } : path === "access-session/end" ? { signal: AbortSignal.timeout(ISSUER_END_BUDGET_MS) } : {}), cache: "no-store", redirect: "error",
    headers: { Authorization: `Bearer ${scope.bearer}`, "X-Tenant-ID": scope.tenant,
      "X-Auth-Session-Token": scope.original, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  requireConnectScope(scope);
  if (!response.ok) throw new Error(response.status === 403 ? "Verify your identity again to change payout details." : "Payout access is unavailable or a prior change is still fenced. Please retry later.");
  // Callers consume secrets directly in Connect.js; never use a query/mutation cache.
  return response.json();
}
