"use client";

import { useQuery } from "@tanstack/react-query";

import { legacyEdgeClient } from "@/lib/legacy-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export const rolesQueryKey = (tenantId: string | null) =>
  ["roles", tenantId] as const;

export function useRoles() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: rolesQueryKey(tenantId),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await legacyEdgeClient().GET(
        "/api/v1/roles/",
        { params: { query: { skip: 0, limit: 100 } } }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`roles: ${response.status}`);
      return data;
    },
  });
}
