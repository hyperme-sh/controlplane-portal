"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { hypermeshFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type AiuditorPolicy = {
  id: string;
  tenant_id: string;
  purpose: "renter" | "ir" | "service" | string;
  prompt_class: string | null;
  connection_id: string | null;
  disposition: "allow" | "hold" | "deny";
  created_at: string;
};

export const policiesQueryKey = (tenantId: string | null) =>
  ["aiuditor", "policies", tenantId] as const;

export function useAiuditorPolicies(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: policiesQueryKey(tenantId),
    enabled: edgeOn && enabled,
    queryFn: () => hypermeshFetch<AiuditorPolicy[]>("/api/v1/aiuditor/policies"),
  });
}

export function useCreatePolicy() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: (body: {
      purpose: string;
      disposition: "allow" | "hold" | "deny";
      prompt_class?: string;
    }) =>
      hypermeshFetch<AiuditorPolicy>("/api/v1/aiuditor/policies", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: policiesQueryKey(tenantId) });
    },
  });
}

export function useDeletePolicy() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: (policyId: string) =>
      hypermeshFetch<void>(`/api/v1/aiuditor/policies/${policyId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: policiesQueryKey(tenantId) });
    },
  });
}
