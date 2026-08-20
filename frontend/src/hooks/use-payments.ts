"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { paymentServiceClient } from "@/lib/gateway-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

const PENDING_CHECKOUT_BILLING_KEY = "panopticon.payments.pending_billing_id";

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

export function rememberPendingCheckoutBillingId(billingRecordId: string): void {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.setItem(PENDING_CHECKOUT_BILLING_KEY, billingRecordId);
}

export function consumePendingCheckoutBillingId(): string | null {
  if (typeof sessionStorage === "undefined") return null;
  const id = sessionStorage.getItem(PENDING_CHECKOUT_BILLING_KEY);
  if (!id) return null;
  sessionStorage.removeItem(PENDING_CHECKOUT_BILLING_KEY);
  return id;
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
      rememberPendingCheckoutBillingId(data.billing_record_id);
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
