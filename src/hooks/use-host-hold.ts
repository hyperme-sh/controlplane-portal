"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { hypermeshFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";
import { useEdgeQueryEnabled } from "./use-query-enabled";

export type HostHold = {
  device_id: string;
  held: boolean;
  state: string;
  reason: string;
  held_at: string | null;
  expires_at: string | null;
  override_id: string | null;
  job_id: string | null;
  job_status: string | null;
  catalog_id: string | null;
  waiting_reason: string | null;
  next_steps: string;
  remaining_requirements: string[];
};

export function useHostHold(deviceId: string) {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  const qc = useQueryClient();
  const queryKey = ["hypermesh", "hold", tenantId, deviceId];
  const path = "/api/v1/hypermesh/host-certification/devices/" + encodeURIComponent(deviceId);
  const query = useQuery({
    queryKey, enabled: enabled && Boolean(deviceId),
    queryFn: () => hypermeshFetch<HostHold>(path + "/hold"),
    refetchInterval: 15000,
  });
  const clear = useMutation({
    mutationFn: (reason: string) => hypermeshFetch<HostHold>(path + "/clear-hold", {
      method: "POST", body: JSON.stringify({ reason }),
    }),
    onSuccess: (data) => {
      qc.setQueryData(queryKey, data);
      void qc.invalidateQueries({ queryKey: ["hypermesh"] });
    },
  });
  return { query, clear };
}
