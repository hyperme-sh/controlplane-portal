"use client";

import { useQuery } from "@tanstack/react-query";

import { userServiceClient } from "@/lib/gateway-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

export type GroupsListParams = {
  limit: number;
  offset: number;
  q?: string;
};

export const groupsListQueryKey = (
  tenantId: string | null,
  params: GroupsListParams
) => ["groups", "list", tenantId, params] as const;

export const groupQueryKey = (tenantId: string | null, groupId: string) =>
  ["groups", "one", tenantId, groupId] as const;

export function useGroupsList(params: GroupsListParams) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled();
  return useQuery({
    queryKey: groupsListQueryKey(tenantId, params),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await userServiceClient().GET(
        "/api/v1/groups",
        {
          params: {
            query: {
              limit: params.limit,
              offset: params.offset,
              q: params.q,
            },
          },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`groups: ${response.status}`);
      return data;
    },
  });
}

export function useGroup(groupId: string | null) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled() && Boolean(groupId);
  return useQuery({
    queryKey: groupQueryKey(tenantId, groupId ?? ""),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await userServiceClient().GET(
        "/api/v1/groups/{group_id}",
        { params: { path: { group_id: groupId as string } } }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`group: ${response.status}`);
      return data;
    },
  });
}
