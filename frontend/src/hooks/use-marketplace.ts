"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  getGatewayAuthSnapshot,
  marketplaceServiceClient,
  paymentServiceClient,
} from "@/lib/gateway-openapi";
import {
  CHECKOUT_NEEDS_TENANT_SESSION,
  checkoutMayStart,
} from "@/lib/tenant-session";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

const PENDING_BILLING_KEY = "panopticon.marketplace.pending_billing_id";
const PENDING_LISTING_KEY = "panopticon.marketplace.pending_listing_id";

export const marketplaceListingsKey = (
  tenantId: string | null,
  publicOnly: boolean,
  listingType: string | undefined,
  mine: boolean,
  limit: number,
  offset: number
) =>
  [
    "marketplace",
    "listings",
    tenantId,
    publicOnly,
    listingType,
    mine,
    limit,
    offset,
  ] as const;

export function useMarketplaceListings(
  publicOnly: boolean,
  listingType: string | undefined,
  mine: boolean,
  limit = 50,
  offset = 0
) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled();
  return useQuery({
    queryKey: marketplaceListingsKey(
      tenantId,
      publicOnly,
      listingType,
      mine,
      limit,
      offset
    ),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await marketplaceServiceClient().GET(
        "/api/v1/marketplace/listings",
        {
          params: {
            query: {
              public_only: publicOnly,
              ...(listingType && listingType !== "all"
                ? { listing_type: listingType }
                : {}),
              mine,
              limit,
              offset,
            },
          },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`listings: ${response.status}`);
      return data;
    },
  });
}

export function useCreateListing() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (body: {
      title: string;
      description: string;
      listing_type: string;
      price_type: string;
      price_amount?: number | null;
      metadata?: Record<string, unknown>;
      is_public: boolean;
    }) => {
      const { data, error, response } = await marketplaceServiceClient().POST(
        "/api/v1/marketplace/listings",
        { body }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`create listing: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("Listing created");
      void qc.invalidateQueries({ queryKey: ["marketplace", "listings", tenantId] });
    },
    onError: (e: Error) => toast.error(e.message || "Create failed"),
  });
}

export function usePurchaseListing() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (args: {
      listingId: string;
      billingRecordId?: string | null;
    }) => {
      const { data, error, response } = await marketplaceServiceClient().POST(
        "/api/v1/marketplace/listings/{listing_id}/purchase",
        {
          params: { path: { listing_id: args.listingId } },
          body:
            args.billingRecordId != null
              ? { billing_record_id: args.billingRecordId }
              : {},
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`purchase: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("Purchase completed");
      void qc.invalidateQueries({ queryKey: ["marketplace", "listings", tenantId] });
    },
    onError: (e: Error) => toast.error(e.message || "Purchase failed"),
  });
}

/** Start Stripe checkout; on return to `?paid=1`, complete purchase using sessionStorage billing id. */
export function useStripeCheckoutForListing() {
  return useMutation({
    mutationFn: async (args: {
      listingId: string;
      priceId: string;
      mode?: "payment" | "subscription";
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
            success_url: `${origin}/dashboard/marketplace?paid=1`,
            cancel_url: `${origin}/dashboard/marketplace?canceled=1`,
          },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`checkout: ${response.status}`);
      if (!data?.billing_record_id || !data.checkout_url) {
        throw new Error("Checkout response incomplete (need billing_record_id and checkout_url)");
      }
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.setItem(PENDING_BILLING_KEY, data.billing_record_id);
        sessionStorage.setItem(PENDING_LISTING_KEY, args.listingId);
      }
      window.location.href = data.checkout_url;
      return data;
    },
    onError: (e: Error) => toast.error(e.message || "Checkout failed"),
  });
}

export function consumePendingCheckout():
  | { billingRecordId: string; listingId: string }
  | null {
  if (typeof sessionStorage === "undefined") return null;
  const billingRecordId = sessionStorage.getItem(PENDING_BILLING_KEY);
  const listingId = sessionStorage.getItem(PENDING_LISTING_KEY);
  if (!billingRecordId || !listingId) return null;
  sessionStorage.removeItem(PENDING_BILLING_KEY);
  sessionStorage.removeItem(PENDING_LISTING_KEY);
  return { billingRecordId, listingId };
}
