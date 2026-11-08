"use client";

import { useQuery } from "@tanstack/react-query";

import { userServiceClient } from "@/lib/edge-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export const dashboardMetricsQueryKey = (
  tenantId: string | null,
) => ["dashboard", "metrics", tenantId, "all"] as const;

export function useDashboardMetrics() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: dashboardMetricsQueryKey(tenantId),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await userServiceClient().GET(
        "/api/v1/users",
        {
          params: { query: { limit: 0 } },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`dashboard: ${response.status}`);
      if (!data || !Number.isSafeInteger(data.total) || data.total < 0) {
        throw new Error("Missing tenant directory count");
      }
      return { total_users: data.total, joined_users: data.total };
    },
  });
}
