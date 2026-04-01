"use client";

import { useQuery } from "@tanstack/react-query";

import { userServiceClient } from "@/lib/gateway-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

export type UsersListParams = {
  limit: number;
  offset: number;
  q?: string;
};

export const usersListQueryKey = (
  tenantId: string | null,
  params: UsersListParams
) => ["users", "list", tenantId, params] as const;

export function useUsersList(params: UsersListParams) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled();
  return useQuery({
    queryKey: usersListQueryKey(tenantId, params),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await userServiceClient().GET(
        "/api/v1/users",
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
      if (!response.ok) throw new Error(`users: ${response.status}`);
      return data;
    },
  });
}
