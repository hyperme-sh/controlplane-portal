"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { hypermeshFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type AiuditorCatalogService = {
  id: string;
  tenant_id: string;
  title: string;
  backend: "hypermesh_class" | "hypermesh_catalog" | "provider" | string;
  class_id: string | null;
  catalog_id: string | null;
  connection_id: string | null;
  meters: string[];
  created_at: string;
};

export type AiuditorAllocation = {
  service_id: string;
  connection_id: string;
  backend: string;
  lease_id: string | null;
  purpose: string;
  exp: string | null;
  /** Pending USDC payment for a lease this grant opened. */
  billing_record_id?: string | null;
  payment_amount_atoms?: number | null;
  payment_test_credit_available?: boolean;
  contract: {
    id: string;
    status: string;
    until: string;
  };
};

export const catalogQueryKey = (tenantId: string | null) =>
  ["aiuditor", "catalog", tenantId] as const;

export function useAiuditorCatalog(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: catalogQueryKey(tenantId),
    enabled: edgeOn && enabled,
    queryFn: () =>
      hypermeshFetch<AiuditorCatalogService[]>("/api/v1/aiuditor/catalog"),
  });
}

export function useCreateCatalogService() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: (body: {
      title: string;
      backend: string;
      class_id?: string;
      catalog_id?: string;
      connection_id?: string;
    }) =>
      hypermeshFetch<AiuditorCatalogService>("/api/v1/aiuditor/catalog", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: catalogQueryKey(tenantId) });
    },
  });
}

export function useAllocateCatalogService() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: ({
      serviceId,
      ...body
    }: {
      serviceId: string;
      renter: string;
      reserved_hours?: number;
    }) =>
      hypermeshFetch<AiuditorAllocation>(
        `/api/v1/aiuditor/catalog/${serviceId}/allocate`,
        {
          method: "POST",
          body: JSON.stringify(body),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: catalogQueryKey(tenantId) });
    },
  });
}
