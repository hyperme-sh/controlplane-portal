"use client";

import { useQuery } from "@tanstack/react-query";

import { userServiceFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

export type PortalControls = {
  org_admin: boolean;
  groups: string[];
  can_invite_members: boolean;
  can_assign_group: boolean;
  can_mint_keys: boolean;
  can_checkout: boolean;
  can_see_host_status: boolean;
  can_see_leases: boolean;
  can_use_ir_door: boolean;
  can_export_ir_receipts: boolean;
};

export const portalControlsQueryKey = (tenantId: string | null) =>
  ["portal-controls", tenantId] as const;

export function usePortalControls() {
  const { tenantId } = useTenant();
  const enabled = useGatewayQueryEnabled();
  return useQuery({
    queryKey: portalControlsQueryKey(tenantId),
    enabled,
    queryFn: () =>
      userServiceFetch<PortalControls>("/api/v1/me/portal-controls"),
  });
}
