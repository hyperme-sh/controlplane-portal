"use client";

import { useQuery } from "@tanstack/react-query";

import { edgeClient } from "@/lib/edge-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export const dashboardMetricsQueryKey = (
  tenantId: string | null,
  filter: string
) => ["dashboard", "metrics", tenantId, filter] as const;

export function useDashboardMetrics(
  filter: "today" | "this_week" | "last_3_months" | "all" = "all"
) {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: dashboardMetricsQueryKey(tenantId, filter),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await edgeClient().GET(
        "/api/v1/dashboard/",
        {
          params: { query: { filter } },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`dashboard: ${response.status}`);
      return data;
    },
  });
}
