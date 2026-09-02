"use client";

import { useQuery } from "@tanstack/react-query";

import { userServiceFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

export type GroupMember = {
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
  role_id: string | null;
  group_id: string;
  group_name: string;
};

export type GroupMemberList = {
  items: GroupMember[];
  total: number;
  limit: number;
  offset: number;
};

export const groupMembersQueryKey = (
  tenantId: string | null,
  groupId: string
) => ["groups", "members", tenantId, groupId] as const;

export function useGroupMembers(groupId: string | null) {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled() && Boolean(groupId);
  return useQuery({
    queryKey: groupMembersQueryKey(tenantId, groupId ?? ""),
    enabled,
    queryFn: () =>
      userServiceFetch<GroupMemberList>(
        `/api/v1/groups/${groupId}/members?limit=50&offset=0`
      ),
  });
}
