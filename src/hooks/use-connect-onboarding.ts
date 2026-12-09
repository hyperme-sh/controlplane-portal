"use client";

import { serviceFetch } from "@/lib/service-connectivity";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTenantSession } from "@/components/tenant-session-context";
import { buildEdgeHeaders } from "@/lib/edge-headers";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { getPaymentServiceBaseUrl } from "@/lib/service-urls";
import { useTenant } from "@/lib/tenant-context";
import { useEdgeQueryEnabled } from "./use-query-enabled";

export type ConnectProfile = { legal_type: "individual" | "sole_proprietor" | "company"; country: string; state: string | null };
export type ConnectOnboarding = { live_transfers_enabled?: boolean; sandbox_native_enrollment?: boolean; native_contact_email_required?: boolean; payout_location_enabled?: boolean; payout_terms_available?: boolean; recovery_reference?: string; access_policy?: "express-probe/v1" | "embedded-api/v1" | "unknown" | null; enabled: boolean; payout_method: "fiat_bank" | "usdc"; eligibility_rule_version: string; admission: { legal_types: ConnectProfile["legal_type"][]; countries: string[]; us_states: string[] }; profile: ConnectProfile | null; creation_status: "pending_creation" | "bound" | "reconciliation_required" | null };

function headers(tenantId: string | null) {
  const auth = getEdgeAuthSnapshot();
  if (auth.mode !== "oidc" || auth.tokenKind !== "tenant_session" || !auth.accessToken || auth.tenantId !== tenantId) throw new Error("Authenticated host session required.");
  return { ...buildEdgeHeaders({ mode: auth.mode, accessToken: auth.accessToken, apiKey: auth.apiKey, tenantId: auth.tenantId ?? tenantId }), "Content-Type": "application/json" };
}

export function useConnectOnboarding() {
  const { tenantId } = useTenant();
  const edgeReady = useEdgeQueryEnabled();
  const { tokenKind } = useTenantSession();
  const authenticated = edgeReady && tokenKind === "tenant_session";
  const query = useQuery<ConnectOnboarding>({
    queryKey: ["payment", "connect-onboarding", tenantId], enabled: authenticated,
    retry: false, refetchOnMount: "always",
    queryFn: async () => {
      const response = await serviceFetch("payment", `${getPaymentServiceBaseUrl()}/api/v1/payments/connect/onboarding`, { headers: headers(tenantId), cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 403 ? "Host management permission required." : "Payout setup could not be loaded. Please try again.");
      return response.json();
    },
  });
  return { ...query, authenticated };
}

export type HostPayoutTerms = {
  terms_version: string;
  terms_text: string;
  recipient_binding: string;
  recipient_account_id: string;
  accepted: boolean;
  skip_cycle: string | null;
};

export function useHostPayoutTerms(instance: string) {
  const { tenantId } = useTenant();
  const { accessToken } = useTenantSession();

  async function fetchTerms(input?: { terms: HostPayoutTerms; action?: "skip" | "resume" }): Promise<HostPayoutTerms> {
    const saved = input?.terms;
    const action = input?.action;
    const route = action ? "payout-preference" : "payout-terms";
    const scope = getEdgeAuthSnapshot();
    if (!accessToken || scope.accessToken !== accessToken) throw new Error("Refresh your host session.");
    const payload = saved && (action ? { recipient_binding: saved.recipient_binding, action } :
      { terms_version: saved.terms_version, recipient_binding: saved.recipient_binding, accept: true });
    const response = await serviceFetch("payment", `${getPaymentServiceBaseUrl()}/api/v1/payments/connect/onboarding/${route}`, {
      method: payload ? "POST" : "GET", headers: headers(tenantId), cache: "no-store", redirect: "error",
      ...(payload && { body: JSON.stringify(payload) }),
    });
    if (!response.ok) throw new Error("Could not confirm the host payout terms. Refresh and try again.");
    const body: HostPayoutTerms = await response.json();
    const current = getEdgeAuthSnapshot();
    if (current.tenantId !== scope.tenantId || current.accessToken !== scope.accessToken || current.tokenKind !== "tenant_session" || current.mode !== "oidc") throw new Error("Your host session changed. Refresh payout setup.");
    if (!body || typeof body.terms_text !== "string" || !body.terms_text
        || typeof body.accepted !== "boolean" || typeof body.terms_version !== "string"
        || typeof body.recipient_binding !== "string" || typeof body.recipient_account_id !== "string"
        || (body.skip_cycle !== null && (typeof body.skip_cycle !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.skip_cycle)))
        || (saved && (!body.accepted || body.recipient_binding !== saved.recipient_binding || body.terms_version !== saved.terms_version))) {
      throw new Error("Could not confirm the host payout terms.");
    }
    return body;
  }

  const terms = useQuery({ queryKey: ["payment", "host-payout-terms", tenantId, instance], gcTime: 0,
    enabled: Boolean(accessToken), queryFn: () => fetchTerms(), retry: false });
  const save = useMutation({
    mutationFn: (input: { terms: HostPayoutTerms; action?: "skip" | "resume" }) => fetchTerms(input),
    onSuccess: () => terms.refetch(),
  });
  return { terms, save };
}

export function validateConnectLink(body: { url?: unknown; expires_at?: unknown }): string {
  if (typeof body.url !== "string" || typeof body.expires_at !== "string") throw new Error("Invalid onboarding link.");
  const url = new URL(body.url);
  if (url.protocol !== "https:" || url.hostname !== "connect.stripe.com" || url.username || url.password || url.hash || (url.port && url.port !== "443") || !(Date.parse(body.expires_at) > Date.now())) throw new Error("Invalid onboarding link.");
  return url.href;
}

export function useOpenConnectOnboarding(
  original?: string, native: boolean | "test" = false, contact?: { email?: string | null },
) {
  const { tenantId } = useTenant();
  return useMutation({ mutationFn: async (profile: ConnectProfile | null) => {
    const scope = getEdgeAuthSnapshot();
    if (native && !profile) throw new Error("A saved profile is required for enrollment.");
    if (native && contact && !contact.email) throw new Error("Your account needs a contact email for Stripe setup.");
    const requestProfile = native && profile && contact?.email
      ? { ...profile, contact_email: contact.email }
      : profile;
    const route = native ? "enrollment" : `onboarding-link${profile ? "" : "/refresh"}`;
    const response = await serviceFetch("payment", `${getPaymentServiceBaseUrl()}/api/v1/payments/connect/${route}`, {
      method: "POST", headers: { ...headers(tenantId), ...(original ? { "X-Auth-Session-Token": original } : {}) }, cache: "no-store", ...(requestProfile ? { body: JSON.stringify(requestProfile) } : {}),
    });
    if (!response.ok) {
      const message = response.status === 403 ? "Host management permission required." : response.status === 409 ? "This account needs reconciliation or its saved profile cannot be changed. Contact support." : response.status === 422 ? "This host profile is not eligible for its payout method." : "Payout setup is unavailable. Please try again.";
      throw new Error(message);
    }
    const body = await response.json();
    const current = getEdgeAuthSnapshot();
    if (current.tenantId !== scope.tenantId || current.accessToken !== scope.accessToken || current.tokenKind !== "tenant_session" || current.mode !== "oidc") throw new Error("Your host session changed. Please retry payout setup.");
    if (native) {
      if (body.creation_status !== "bound" || body.live_transfers_enabled !== (native === true)) throw new Error("Native enrollment is unavailable.");
      return null;
    }
    return validateConnectLink(body);
  }});
}

export type ConnectProviderStatus = {
  payout_schedules?: { context_confirmed: boolean; platform_interval: "manual" | "daily" | "weekly" | "monthly" | "unknown"; recipient_interval: "manual" | "daily" | "weekly" | "monthly" | "unknown"; observed_at: string } | null;
  bank_destination?: { checks_passed: boolean; reason: string; observed_at: string; bank_id: string | null } | null;
  kyc_status: "complete" | "incomplete" | "unknown"; kyc_scope: "sandbox_current_requirements" | "live_current_requirements"; kyc_policy: "stripe-recipient-current-requirements-v1";
  capability_status: string; identity_eligible: boolean; requirements_status: string;
  dashboard_available: boolean; observed_at: string; live_transfers_enabled: boolean;
};

export function useConnectProviderAction() {
  const { tenantId } = useTenant();
  return useMutation({ mutationFn: async (action: "status" | "dashboard-link") => {
    const scope = getEdgeAuthSnapshot();
    const response = await serviceFetch("payment", `${getPaymentServiceBaseUrl()}/api/v1/payments/connect/${action}`, {
      method: action === "status" ? "GET" : "POST", headers: headers(tenantId), cache: "no-store",
    });
    if (!response.ok) throw new Error(response.status === 403 ? "Host management permission required." : "Stripe account access is unavailable. Please try again.");
    const body = await response.json();
    const current = getEdgeAuthSnapshot();
    if (current.tenantId !== scope.tenantId || current.accessToken !== scope.accessToken || current.tokenKind !== "tenant_session" || current.mode !== "oidc") throw new Error("Your host session changed. Please retry.");
    if (action === "dashboard-link") {
      const url = new URL(body.url);
      if (url.protocol !== "https:" || !["stripe.com", "connect.stripe.com"].includes(url.hostname) || url.username || url.password || url.hash || url.port || !url.pathname.startsWith("/express/")) throw new Error("Invalid dashboard link.");
      return { url: url.href };
    }
    return body as ConnectProviderStatus;
  }});
}
