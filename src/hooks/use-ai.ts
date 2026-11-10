"use client";
import { legacyAiServiceClient } from "@/lib/legacy-openapi";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { getEdgeAuthSnapshot, paymentServiceClient } from "@/lib/edge-openapi";
import type { components } from "@/lib/schema/legacy-monolith-api";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type InferenceRequest = components["schemas"]["InferenceRequest"];

export const aiUsageHistoryPrefix = (tenantId: string | null) =>
  ["ai", "usage", "history", tenantId] as const;

export const aiUsageHistoryKey = (
  tenantId: string | null,
  limit: number,
  offset: number,
  userId: string | undefined
) => [...aiUsageHistoryPrefix(tenantId), limit, offset, userId] as const;

export function useAiUsageHistory(
  limit = 50,
  offset = 0,
  userId?: string,
  refetchIntervalMs?: number
) {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: aiUsageHistoryKey(tenantId, limit, offset, userId),
    enabled,
    refetchInterval: refetchIntervalMs ?? false,
    queryFn: async () => {
      const { data, error, response } = await legacyAiServiceClient().GET(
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
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: aiUsageSummaryKey(tenantId),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await legacyAiServiceClient().GET(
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
  const enabled = useEdgeQueryEnabled();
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
  return useMutation({
    mutationFn: async (body: InferenceRequest) => {
      // Use the same request-time tenant snapshot as the transport, rather than
      // a later render's selection when an in-flight request finishes.
      const inferenceTenantId = getEdgeAuthSnapshot().tenantId;
      const { data, error, response } = await legacyAiServiceClient().POST(
        "/api/v1/ai/inference",
        { body }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`inference: ${response.status}`);
      if (inferenceTenantId) {
        // A tenant switch must not refetch old cache entries using the new
        // tenant's credentials. They stay stale until that tenant is selected.
        const refetchType = getEdgeAuthSnapshot().tenantId === inferenceTenantId ? "active" : "none";
        void qc.invalidateQueries({ queryKey: aiUsageHistoryPrefix(inferenceTenantId), refetchType });
        void qc.invalidateQueries({ queryKey: aiUsageSummaryKey(inferenceTenantId), refetchType });
        void qc.invalidateQueries({ queryKey: cryptoBudgetsKey(inferenceTenantId), refetchType });
      }
      return data;
    },
    onError: (e: Error) => toast.error(e.message || "Inference failed"),
  });
}
