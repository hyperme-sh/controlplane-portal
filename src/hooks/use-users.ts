"use client";

import { useQuery } from "@tanstack/react-query";

import { userServiceClient } from "@/lib/edge-openapi";
import { PortalFetchError } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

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
  const enabled = useEdgeQueryEnabled();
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
      if (!response.ok) throw new PortalFetchError("Could not load users", response.status);
      if (error) throw error;
      if (!data) throw new Error("Missing users response");
      return { ...data, items: data.items ?? [] };
    },
  });
}
