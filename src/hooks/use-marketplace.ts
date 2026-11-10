"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { legacyMarketplaceServiceClient } from "@/lib/legacy-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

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
  const enabled = useEdgeQueryEnabled();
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
      const { data, error, response } = await legacyMarketplaceServiceClient().GET(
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
      const { data, error, response } = await legacyMarketplaceServiceClient().POST(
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
      const { data, error, response } = await legacyMarketplaceServiceClient().POST(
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
