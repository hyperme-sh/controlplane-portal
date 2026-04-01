"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { marketplaceServiceClient } from "@/lib/gateway-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

export const marketplaceListingsKey = (
  tenantId: string | null,
  publicOnly: boolean,
  limit: number,
  offset: number
) => ["marketplace", "listings", tenantId, publicOnly, limit, offset] as const;

export function useMarketplaceListings(
  publicOnly: boolean,
  limit = 50,
  offset = 0
) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled();
  return useQuery({
    queryKey: marketplaceListingsKey(tenantId, publicOnly, limit, offset),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await marketplaceServiceClient().GET(
        "/api/v1/marketplace/listings",
        {
          params: {
            query: { public_only: publicOnly, limit, offset },
          },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`listings: ${response.status}`);
      return data;
    },
  });
}

export function usePurchaseListing() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (listingId: string) => {
      const { data, error, response } = await marketplaceServiceClient().POST(
        "/api/v1/marketplace/listings/{listing_id}/purchase",
        { params: { path: { listing_id: listingId } } }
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
