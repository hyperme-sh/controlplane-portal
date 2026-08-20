"use client";

import { useQuery } from "@tanstack/react-query";

import { gatewayClient } from "@/lib/gateway-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

export const rolesQueryKey = (tenantId: string | null) =>
  ["roles", tenantId] as const;

export function useRoles() {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled();
  return useQuery({
    queryKey: rolesQueryKey(tenantId),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await gatewayClient().GET(
        "/api/v1/roles/",
        { params: { query: { skip: 0, limit: 100 } } }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`roles: ${response.status}`);
      return data;
    },
  });
}
