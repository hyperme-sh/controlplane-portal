"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "next-auth/react";
import { PortalFetchError } from "@/lib/portal-fetch";

import { getEdgeAuthSnapshot, paymentServiceClient } from "@/lib/edge-openapi";
import { buildEdgeHeaders } from "@/lib/edge-headers";
import { getPaymentServiceBaseUrl } from "@/lib/service-urls";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export const billingRecordsQueryKey = (
  tenantId: string | null,
  limit: number,
  offset: number,
) => ["payment", "billing-records", tenantId, limit, offset] as const;

export const billingRecordQueryKey = (
  tenantId: string | null,
  billingRecordId: string,
) => ["payment", "billing-record", tenantId, billingRecordId] as const;

export function useBillingRecords(limit = 50, offset = 0, allowed = true) {
  const { data: session } = useSession();
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: [...billingRecordsQueryKey(tenantId, limit, offset), session?.accountSubject],
    enabled: enabled && allowed,
    queryFn: async () => {
      const { data, response } = await paymentServiceClient().GET(
        "/api/v1/payments/billing-records",
        { params: { query: { limit, offset } } },
      );
      if (!response.ok) throw new PortalFetchError("Payment history could not be loaded", response.status);
      if (!data) throw new Error("Missing billing records response");
      return { ...data, items: data.items ?? [] };
    },
  });
}

export function useBillingRecord(
  billingRecordId: string | null,
  pollPending = false,
) {
  const { data: session } = useSession();
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled() && Boolean(billingRecordId);
  return useQuery({
    queryKey: [...billingRecordQueryKey(tenantId, billingRecordId ?? ""), session?.accountSubject],
    enabled,
    refetchInterval: pollPending
      ? (query) => (!query.state.error && query.state.data?.status === "pending" ? 5000 : false)
      : false,
    queryFn: async () => {
      const { data, response } = await paymentServiceClient().GET(
        "/api/v1/payments/billing-records/{billing_record_id}",
        { params: { path: { billing_record_id: billingRecordId! } } },
      );
      if (!response.ok) throw new PortalFetchError("Payment could not be loaded", response.status);
      return data;
    },
  });
}

export type UsageRecordResult = {
  billing_record_id: string;
  status: string;
  quantity: number;
  commitment_billing_record_id: string;
  identifier: string | null;
  stripe_meter_event_posted: boolean;
  stripe_meter_event_name: string | null;
};

/** Internal usage billing_record; optional Stripe Billing meter event (not meter setup). */
export function useCreateUsageRecord() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (args: {
      commitmentBillingRecordId: string;
      quantity: number;
      eventName?: string;
      identifier?: string;
    }) => {
      const auth = getEdgeAuthSnapshot();
      const headers = new Headers(
        buildEdgeHeaders({
          mode: auth.mode,
          accessToken: auth.accessToken,
          apiKey: auth.apiKey,
          tenantId: auth.tenantId ?? tenantId,
        }),
      );
      headers.set("Content-Type", "application/json");
      const res = await fetch(
        `${getPaymentServiceBaseUrl()}/api/v1/payments/usage-records`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            commitment_billing_record_id: args.commitmentBillingRecordId,
            quantity: args.quantity,
            ...(args.eventName ? { event_name: args.eventName } : {}),
            ...(args.identifier ? { identifier: args.identifier } : {}),
          }),
        },
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `usage record: ${res.status}`);
      }
      return (await res.json()) as UsageRecordResult;
    },
    onSuccess: () => {
      toast.success("Usage recorded");
      void qc.invalidateQueries({
        queryKey: ["payment", "billing-records", tenantId],
      });
    },
    onError: (e: Error) => toast.error(e.message || "Usage record failed"),
  });
}

export type UsdcLeasePayment = {
  billing_record_id: string;
  status: "pending" | "succeeded" | "failed" | "refunded";
  amount_cents: number;
  amount_atoms: number;
  chain_id: number | null;
  test_credit_available: boolean;
};

/** Open a pending USDC payment bound to a marketplace listing. */
export function useOpenUsdcListingPayment() {
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (args: { listingId: string; amountCents: number }) => {
      const auth = getEdgeAuthSnapshot();
      const headers = new Headers(
        buildEdgeHeaders({
          mode: auth.mode,
          accessToken: auth.accessToken,
          apiKey: auth.apiKey,
          tenantId: auth.tenantId ?? tenantId,
        }),
      );
      headers.set("Content-Type", "application/json");
      const res = await fetch(
        `${getPaymentServiceBaseUrl()}/api/v1/payments/usdc/lease-payments`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            amount_cents: args.amountCents,
            listing_id: args.listingId,
          }),
        },
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `USDC payment: ${res.status}`);
      }
      return (await res.json()) as UsdcLeasePayment;
    },
    onError: (e: Error) => toast.error(e.message || "USDC payment failed"),
  });
}

/** Settle a pending USDC lease payment from the test-network credit. */
export function useSettleUsdcTestCredit() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (billingRecordId: string) => {
      const auth = getEdgeAuthSnapshot();
      const headers = new Headers(
        buildEdgeHeaders({
          mode: auth.mode,
          accessToken: auth.accessToken,
          apiKey: auth.apiKey,
          tenantId: auth.tenantId ?? tenantId,
        }),
      );
      headers.set("Content-Type", "application/json");
      const res = await fetch(
        `${getPaymentServiceBaseUrl()}/api/v1/payments/usdc/lease-payments/${encodeURIComponent(billingRecordId)}/test-credit`,
        { method: "POST", headers, body: "{}" },
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `USDC test credit: ${res.status}`);
      }
      return (await res.json()) as UsdcLeasePayment;
    },
    onSuccess: () => {
      toast.success("Paid with test USDC credit");
      void qc.invalidateQueries({ queryKey: ["payment"] });
      void qc.invalidateQueries({ queryKey: ["hypermesh"] });
    },
    onError: (e: Error) => toast.error(e.message || "USDC payment failed"),
  });
}

function paymentHeaders(tenantId: string | null) {
  const auth = getEdgeAuthSnapshot();
  return buildEdgeHeaders({
    mode: auth.mode,
    accessToken: auth.accessToken,
    apiKey: auth.apiKey,
    tenantId: auth.tenantId ?? tenantId,
  });
}

export function useStablecoinCheckoutConfig() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: ["payment", "stablecoin-checkout-config", tenantId],
    enabled,
    retry: false,
    queryFn: async () => {
      const response = await fetch(
        `${getPaymentServiceBaseUrl()}/api/v1/payments/stripe/stablecoin-checkout/config`,
        { headers: paymentHeaders(tenantId) },
      );
      if (!response.ok)
        throw new Error("Payment availability could not be loaded");
      const body = await response.json();
      return {
        enabled: body.enabled === true,
        currency: body.currency as string | undefined,
        minimumChargeCents: body.minimum_charge_cents as number | undefined,
        maximumChargeCents: body.maximum_charge_cents as number | undefined,
      };
    },
  });
}

export function useStablecoinCheckoutEnabled() {
  const query = useStablecoinCheckoutConfig();
  return { ...query, data: query.data?.enabled };
}

export function useOpenStablecoinCheckout() {
  const { tenantId } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (billingRecordId: string) => {
      const response = await fetch(
        `${getPaymentServiceBaseUrl()}/api/v1/payments/usdc/lease-payments/${encodeURIComponent(billingRecordId)}/stripe-checkout`,
        { method: "POST", headers: paymentHeaders(tenantId) },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          typeof body?.detail === "string"
            ? body.detail
            : "Payment could not be opened. Please try again.",
        );
      }
      const body = await response.json();
      const url = new URL(body.checkout_url);
      if (
        url.protocol !== "https:" ||
        !["checkout.stripe.com", "crypto.stripe.com"].includes(url.hostname) ||
        url.username ||
        url.password ||
        (url.port && url.port !== "443") ||
        body.billing_record_id !== billingRecordId
      ) {
        throw new Error("Payment returned an invalid checkout link");
      }
      return { checkoutUrl: url.href };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["payment"] });
    },
  });
}
