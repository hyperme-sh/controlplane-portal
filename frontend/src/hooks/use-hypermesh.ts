"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { hypermeshFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useGatewayQueryEnabled } from "./use-query-enabled";

export type HostStatus = {
  id: string;
  tenant_id: string;
  class_id: string;
  host_org_id: string;
  serial: string;
  path_b_state: "green" | "suspended" | "never-run";
  sell_state: "selling" | "paused" | "draining" | "off" | "n/a";
  enrolled: boolean;
  last_heartbeat_at: string | null;
  last_path_b_at: string | null;
};

export type HypermeshLease = {
  id: string;
  kind: string;
  status: string;
  catalog_id: string | null;
  class_id: string;
  gross_cents: number | null;
  usage: { token_count: number; loaded_hours: number };
  checkout_url: string | null;
  created_at: string;
  purpose?: "renter" | "ir" | "service";
};

export const hypermeshHostsQueryKey = (tenantId: string | null) =>
  ["hypermesh", "hosts", tenantId] as const;

export const hypermeshLeasesQueryKey = (tenantId: string | null) =>
  ["hypermesh", "leases", tenantId] as const;

export function useHypermeshHosts(enabled: boolean) {
  const { tenantId } = useTenant();
  const gatewayOn = useGatewayQueryEnabled();
  return useQuery({
    queryKey: hypermeshHostsQueryKey(tenantId),
    enabled: gatewayOn && enabled,
    queryFn: () =>
      hypermeshFetch<HostStatus[]>("/api/v1/hypermesh/devices?view=portal"),
  });
}

export function useHypermeshLeases(enabled: boolean) {
  const { tenantId } = useTenant();
  const gatewayOn = useGatewayQueryEnabled();
  return useQuery({
    queryKey: hypermeshLeasesQueryKey(tenantId),
    enabled: gatewayOn && enabled,
    queryFn: () => hypermeshFetch<HypermeshLease[]>("/api/v1/hypermesh/leases"),
  });
}

export function useCreateHypermeshLease() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (body: {
      kind: "p2_loaded_model" | "p1_hardware";
      renter_user_id: string;
      catalog_id?: string;
      class_id?: string;
      success_url: string;
      cancel_url: string;
      purpose?: "renter" | "ir" | "service";
    }) => {
      return hypermeshFetch<HypermeshLease>("/api/v1/hypermesh/leases", {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    onSuccess: (lease) => {
      toast.success("Checkout started");
      void qc.invalidateQueries({ queryKey: hypermeshLeasesQueryKey(tenantId) });
      if (lease.checkout_url) {
        window.location.assign(lease.checkout_url);
      }
    },
    onError: (e: Error) => {
      toast.error(e.message || "Checkout failed");
    },
  });
}
