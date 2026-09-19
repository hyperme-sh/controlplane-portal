"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { getGatewayAuthSnapshot, paymentServiceClient } from "@/lib/gateway-openapi";
import { buildGatewayHeaders } from "@/lib/gateway-headers";
import { getPaymentServiceBaseUrl } from "@/lib/service-urls";
import {
  CHECKOUT_NEEDS_TENANT_SESSION,
  checkoutMayStart,
} from "@/lib/tenant-session";
import { TENANT_STORAGE_KEY, useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

const PENDING_CHECKOUT_BILLING_KEY = "panopticon.payments.pending_checkout";

type PendingCheckout = {
  tenantId: string;
  billingRecordId: string;
};

function readStoredTenantId(hookTenant: string | null): string | null {
  if (hookTenant) return hookTenant;
  if (typeof localStorage === "undefined") return null;
  return localStorage.getItem(TENANT_STORAGE_KEY);
}

export const billingRecordsQueryKey = (
  tenantId: string | null,
  limit: number,
  offset: number
) => ["payment", "billing-records", tenantId, limit, offset] as const;

export const billingRecordQueryKey = (
  tenantId: string | null,
  billingRecordId: string
) => ["payment", "billing-record", tenantId, billingRecordId] as const;

export function useBillingRecords(limit = 50, offset = 0) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled();
  return useQuery({
    queryKey: billingRecordsQueryKey(tenantId, limit, offset),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await paymentServiceClient().GET(
        "/api/v1/payments/billing-records",
        { params: { query: { limit, offset } } }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`billing records: ${response.status}`);
      return data;
    },
  });
}

export function useBillingRecord(billingRecordId: string | null) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled() && Boolean(billingRecordId);
  return useQuery({
    queryKey: billingRecordQueryKey(tenantId, billingRecordId ?? ""),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await paymentServiceClient().GET(
        "/api/v1/payments/billing-records/{billing_record_id}",
        { params: { path: { billing_record_id: billingRecordId! } } }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`billing record: ${response.status}`);
      return data;
    },
  });
}

export function rememberPendingCheckoutBillingId(
  billingRecordId: string,
  tenantId: string | null
): void {
  if (typeof sessionStorage === "undefined" || !tenantId) return;
  const pending: PendingCheckout = { tenantId, billingRecordId };
  sessionStorage.setItem(PENDING_CHECKOUT_BILLING_KEY, JSON.stringify(pending));
}

export function consumePendingCheckoutBillingId(
  tenantId: string | null
): string | null {
  if (typeof sessionStorage === "undefined") return null;
  const raw = sessionStorage.getItem(PENDING_CHECKOUT_BILLING_KEY);
  if (!raw) return null;
  sessionStorage.removeItem(PENDING_CHECKOUT_BILLING_KEY);
  try {
    const parsed = JSON.parse(raw) as PendingCheckout;
    if (
      parsed?.billingRecordId &&
      parsed.tenantId &&
      parsed.tenantId === tenantId
    ) {
      return parsed.billingRecordId;
    }
  } catch {
    // Drop legacy unscoped ids rather than fetch under the wrong tenant.
  }
  return null;
}

export function useCreateStripeCheckout() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (args: {
      priceId: string;
      mode?: "payment" | "subscription";
      successUrl?: string;
      cancelUrl?: string;
    }) => {
      if (!checkoutMayStart(getGatewayAuthSnapshot())) {
        throw new Error(CHECKOUT_NEEDS_TENANT_SESSION);
      }
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const { data, error, response } = await paymentServiceClient().POST(
        "/api/v1/payments/stripe/checkout-sessions",
        {
          body: {
            mode: args.mode ?? "payment",
            price_id: args.priceId,
            success_url:
              args.successUrl ?? `${origin}/dashboard/payments?checkout=success`,
            cancel_url:
              args.cancelUrl ?? `${origin}/dashboard/payments?checkout=canceled`,
          },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`checkout: ${response.status}`);
      if (!data?.billing_record_id) {
        throw new Error("Checkout response missing billing_record_id");
      }
      rememberPendingCheckoutBillingId(
        data.billing_record_id,
        readStoredTenantId(tenantId)
      );
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: ["payment", "billing-records", tenantId],
      });
    },
    onError: (e: Error) => toast.error(e.message || "Checkout failed"),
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
      const auth = getGatewayAuthSnapshot();
      const headers = new Headers(
        buildGatewayHeaders({
          mode: auth.mode,
          accessToken: auth.accessToken,
          apiKey: auth.apiKey,
          tenantId: auth.tenantId ?? tenantId,
        })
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
        }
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
