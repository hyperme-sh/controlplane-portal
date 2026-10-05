"use client";

import { useTenantSession } from "@/components/tenant-session-context";
import { useQuery } from "@tanstack/react-query";

import { userServiceFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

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
  const queryEnabled = useEdgeQueryEnabled();
  const { tokenKind } = useTenantSession();
  const enabled = queryEnabled && tokenKind === "tenant_session";
  return useQuery({
    queryKey: portalControlsQueryKey(tenantId),
    enabled,
    refetchInterval: query => query.state.status === "error" ? 30_000 : false,
    queryFn: () =>
      userServiceFetch<PortalControls>("/api/v1/me/portal-controls"),
  });
}
