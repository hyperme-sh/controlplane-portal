"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { paymentServiceClient } from "@/lib/gateway-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

export const budgetQueryKey = (tenantId: string | null, budgetId: string) =>
  ["payment", "budget", tenantId, budgetId] as const;

export function useCryptoBudget(budgetId: string | null) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled() && Boolean(budgetId);
  return useQuery({
    queryKey: budgetQueryKey(tenantId, budgetId ?? ""),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await paymentServiceClient().GET(
        "/api/v1/budgets/{budget_id}",
        { params: { path: { budget_id: budgetId! } } }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`budget: ${response.status}`);
      return data;
    },
  });
}

export function useCreateCryptoBudget() {
  return useMutation({
    mutationFn: async (body: {
      mint_pubkey: string;
      ceiling_lamports: number;
      label?: string | null;
    }) => {
      const { data, error, response } = await paymentServiceClient().POST(
        "/api/v1/budgets",
        { body }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`create budget: ${response.status}`);
      return data;
    },
    onSuccess: () => toast.success("Budget created"),
    onError: (e: Error) => toast.error(e.message || "Budget create failed"),
  });
}
