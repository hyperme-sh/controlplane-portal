"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { aiServiceClient, paymentServiceClient } from "@/lib/gateway-openapi";
import type { components } from "@/lib/schema/panopticon-api";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

export type InferenceRequest = components["schemas"]["InferenceRequest"];

export const aiUsageHistoryKey = (
  tenantId: string | null,
  limit: number,
  offset: number,
  userId: string | undefined
) => ["ai", "usage", "history", tenantId, limit, offset, userId] as const;

export function useAiUsageHistory(
  limit = 50,
  offset = 0,
  userId?: string,
  refetchIntervalMs?: number
) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled();
  return useQuery({
    queryKey: aiUsageHistoryKey(tenantId, limit, offset, userId),
    enabled,
    refetchInterval: refetchIntervalMs ?? false,
    queryFn: async () => {
      const { data, error, response } = await aiServiceClient().GET(
        "/api/v1/ai/usage/history",
        {
          params: {
            query: {
              limit,
              offset,
              ...(userId ? { user_id: userId } : {}),
            },
          },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`usage history: ${response.status}`);
      return data;
    },
  });
}

export const aiUsageSummaryKey = (tenantId: string | null) =>
  ["ai", "usage", "summary", tenantId] as const;

export function useAiUsageSummary() {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled();
  return useQuery({
    queryKey: aiUsageSummaryKey(tenantId),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await aiServiceClient().GET(
        "/api/v1/ai/usage/summary"
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`usage summary: ${response.status}`);
      return data;
    },
  });
}

export const cryptoBudgetsKey = (tenantId: string | null) =>
  ["payment", "budgets", tenantId] as const;

export function useCryptoBudgetsList(limit = 50, offset = 0) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled();
  return useQuery({
    queryKey: [...cryptoBudgetsKey(tenantId), limit, offset],
    enabled,
    queryFn: async () => {
      const { data, error, response } = await paymentServiceClient().GET(
        "/api/v1/budgets",
        {
          params: { query: { limit, offset } },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`budgets: ${response.status}`);
      return data;
    },
  });
}

export function useAiInference() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (body: InferenceRequest) => {
      const { data, error, response } = await aiServiceClient().POST(
        "/api/v1/ai/inference",
        { body }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`inference: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ai", "usage", tenantId] });
      void qc.invalidateQueries({ queryKey: cryptoBudgetsKey(tenantId) });
    },
    onError: (e: Error) => toast.error(e.message || "Inference failed"),
  });
}
