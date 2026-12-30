"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { toast } from "sonner";

import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import {
  hypermeshFetch,
  hypermeshFetchAllowMissing,
  portalFetchStatus,
} from "@/lib/portal-fetch";
import {
  CHECKOUT_NEEDS_TENANT_SESSION,
  checkoutMayStart,
} from "@/lib/tenant-session";
import type { CallerHostOrg } from "@/lib/hypermesh-host-org";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type HostStatus = {
  schedule_hold?: boolean;
  reboot_required?: boolean;
  certification_fresh?: boolean | null;
  stale?: boolean;
  id: string;
  tenant_id: string;
  class_id: string;
  host_org_id: string;
  serial: string;
  host_name?: string | null;
  archived_at?: string | null;
  path_b_state: "green" | "suspended" | "never-run";
  sell_state: "selling" | "paused" | "draining" | "off" | "n/a";
  enrolled: boolean;
  last_heartbeat_at: string | null;
  last_path_b_at: string | null;
  tunnel_status?: "none" | "allocated" | "revoked";
  tunnel_peer_set?: boolean;
  tunnel_ack_applied?: boolean;
  last_uptime_s?: number | null;
  ticket_id?: string | null;
  certified_catalog_ids?: string[];
};

export type HypermeshLease = {
  id: string;
  kind: string;
  status: string;
  catalog_id: string | null;
  class_id: string;
  gross_cents: number | null;
  payment_currency?: string | null;
  usage: { token_count: number; loaded_hours: number };
  created_at: string;
  purpose?: "renter" | "ir" | "service";
  host_org_id?: string | null;
  device_id?: string | null;
  billing_record_id?: string | null;
  payment_amount_atoms?: number | null;
  payment_test_credit_available?: boolean;
  activated_at?: string | null;
  ended_at?: string | null;
  renter_user_id?: string;
};

export type CertifiedHostRef = {
  device_id: string;
  public_label: string;
};

export type ProtectionMode = "physical_memory" | "confidential_execution";

export type RenterHost = {
  device_id: string;
  public_label: string;
  class_id: string;
  certified: boolean;
  online: boolean;
  sell_state: string;
  certified_catalog_ids?: string[];
  qualified_protection_modes?: ProtectionMode[];
};

export const EMPTY_RENTER_HOSTS_COPY = "No hosts available.";
export const HOST_LEASE_REJECT_COPY = "That host cannot take this lease.";

export type CatalogEntry = {
  certification_state?: "certified" | "soak_pending" | "candidate";
  id: string;
  artifact_name: string;
  class_id: string;
  certified: boolean;
  per_1k_token_cents: number;
  loaded_hour_min_cents: number;
  quant?: string | null;
  format?: string | null;
  runtime?: string | null;
  image_digest?: string | null;
  tokens_per_sec?: number | null;
  certified_hosts?: CertifiedHostRef[];
};

export type RenterCatalogEntry = {
  id: string;
  artifact_name?: string;
  class_id?: string;
  certified?: boolean;
  certified_hosts?: CertifiedHostRef[];
};

export type HardwareClass = {
  id: string;
  vendor: string;
  sku: string;
  module?: string;
  hourly_rate_cents: number;
  public_sku: boolean;
  advertised_envelope?: string | null;
};

export type PathAAttest = {
  sku: string;
  vendor: string;
  module: string;
  intake_result?: string;
  identity: string;
};

export type DeviceCreateBody = {
  class_id: string;
  /** Omit to register under the caller's own host organization. */
  host_org_id?: string;
  serial: string;
  path_a: PathAAttest;
  role?: "host";
};

export type DeviceCreated = HostStatus & {
  issued_enroll_token?: string | null;
};

export function pathAFromClass(
  cls: Pick<HardwareClass, "id" | "sku" | "vendor" | "module">,
  serial: string
): PathAAttest {
  return {
    sku: cls.sku,
    vendor: cls.vendor,
    module: cls.module?.trim() || cls.sku,
    intake_result: cls.id === "darwin-arm64-lab" ? "pending" : "accepted",
    identity: serial,
  };
}

/** T1 Path B / AGX bench run. Bind only these fields — do not invent extras. */
export type PathBRun = {
  run_id: string;
  device_id: string;
  class_id: string;
  suite_id: string | null;
  status: string;
  path_b_state: HostStatus["path_b_state"] | string;
  created_at: string;
  completed_at: string | null;
  tokens_per_sec: number | null;
  power_w: number | null;
  thermal_c: number | null;
};

export type PathBDeviceRuns = {
  device_id: string;
  class_id: string;
  path_b_state: HostStatus["path_b_state"] | string;
  last_path_b_at: string | null;
  runs: PathBRun[];
};

export type ScorecardRecord = {
  id: string;
  device_id: string;
  catalog_id: string;
  class_id: string;
  serial: string;
  image_hash: string;
  runtime: string;
  prompt_pack: string;
  image_digest?: string | null;
  sample_ms: number | null;
  decode_tok_s: number | null;
  sustained: boolean;
  thermal_c: number | null;
  recorded_at: string;
};

export type PayoutDue = {
  lease_id: string;
  host_org_id?: string;
  kind: string;
  status?: "pending" | "settled" | string;
  gross_cents: number;
  net_cents?: number | null;
  take_bps?: number;
  stripe_cut_cents?: number;
  platform_take_cents?: number;
  net_usdc_atoms?: number | null;
  host_paid?: boolean;
};

export const hypermeshHostsQueryKey = (tenantId: string | null) =>
  ["hypermesh", "hosts", tenantId] as const;

export const hypermeshCallerHostOrgQueryKey = (tenantId: string | null) =>
  ["hypermesh", "host-org", tenantId] as const;

export const hypermeshLeasesQueryKey = (tenantId: string | null) =>
  ["hypermesh", "leases", tenantId] as const;

export const hypermeshCatalogQueryKey = (tenantId: string | null) =>
  ["hypermesh", "catalog", tenantId] as const;

export const hypermeshClassesQueryKey = (tenantId: string | null) =>
  ["hypermesh", "classes", tenantId] as const;

export const hypermeshPayoutsQueryKey = (tenantId: string | null) =>
  ["hypermesh", "payouts", tenantId] as const;

export const hypermeshRenterHostsQueryKey = (
  tenantId: string | null,
  catalogId: string | null
) => ["hypermesh", "renter-hosts", tenantId, catalogId] as const;

export const hypermeshPathBDeviceRunsQueryKey = (
  tenantId: string | null,
  deviceId: string | null
) => ["hypermesh", "path-b", "devices", tenantId, deviceId] as const;

export const hypermeshPathBRunQueryKey = (
  tenantId: string | null,
  runId: string | null
) => ["hypermesh", "path-b", "runs", tenantId, runId] as const;

export type LeaseAuditEvent = {
  event_id: string;
  tenant_id: string;
  lease_id: string;
  status: string;
  kind: string;
  class_id: string;
  catalog_id: string;
  recorded_at: string;
  reason: string;
};

export const hypermeshLeaseAuditQueryKey = (
  tenantId: string | null,
  leaseId: string | null
) => ["hypermesh", "leases", tenantId, leaseId, "audit"] as const;

export function useHypermeshHosts(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: hypermeshHostsQueryKey(tenantId),
    enabled: edgeOn && enabled,
    queryFn: () =>
      hypermeshFetch<HostStatus[]>("/api/v1/hypermesh/devices?view=portal"),
  });
}

export function useOwnedHosts(enabled: boolean) {
  const { tenantId } = useTenant();
  const { data: session } = useSession();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: [...hypermeshHostsQueryKey(tenantId), "owned", session?.accountSubject],
    enabled: edgeOn && enabled,
    queryFn: () => hypermeshFetch<HostStatus[]>("/api/v1/hypermesh/host-org/devices"),
  });
}

/** The signed-in caller's own host organization (never another host's). */
export function useCallerHostOrg(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: hypermeshCallerHostOrgQueryKey(tenantId),
    enabled: edgeOn && enabled,
    retry: false,
    queryFn: () => hypermeshFetch<CallerHostOrg>("/api/v1/hypermesh/host-org"),
  });
}

export function useHostWorkloads() {
  const { tenantId } = useTenant();
  const { data: session } = useSession();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: ["hypermesh", "host-workloads", tenantId, session?.accountSubject],
    enabled,
    queryFn: () => hypermeshFetch<{device_id: string; host_name: string; running: number; awaiting_start: number}[]>("/api/v1/hypermesh/host-org/workloads"),
  });
}

export function useHypermeshLeases(enabled: boolean) {
  const { data: session } = useSession();
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: [...hypermeshLeasesQueryKey(tenantId), "list", session?.accountSubject],
    enabled: edgeOn && enabled,
    queryFn: () => hypermeshFetch<HypermeshLease[]>("/api/v1/hypermesh/leases"),
  });
}

export function useHypermeshLease(leaseId: string | null) {
  const { data: session } = useSession();
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: [...hypermeshLeasesQueryKey(tenantId), leaseId, session?.accountSubject] as const,
    enabled: edgeOn && Boolean(leaseId),
    refetchInterval: query => query.state.error || ["ended", "refunded", "failed"].includes(query.state.data?.status ?? "") ? false : 5000,
    queryFn: () =>
      hypermeshFetch<HypermeshLease>(
        `/api/v1/hypermesh/leases/${leaseId as string}`
      ),
  });
}

export function useHypermeshLeaseAudit(
  leaseId: string | null,
  enabled = true
) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: hypermeshLeaseAuditQueryKey(tenantId, leaseId),
    enabled: edgeOn && enabled && Boolean(leaseId),
    queryFn: async () => {
      const body = await hypermeshFetch<{ events?: LeaseAuditEvent[] }>(
        `/api/v1/hypermesh/leases/${leaseId as string}/audit`
      );
      return body.events ?? [];
    },
  });
}

export function useHypermeshRenterHosts(
  catalogId: string | null,
  enabled?: boolean,
  protectionRequirements: ProtectionMode[] = []
) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  const requirements = [...new Set(protectionRequirements)].sort((a, b) => a < b ? -1 : Number(a > b));
  const params = new URLSearchParams();
  if (catalogId) params.set("catalog_id", catalogId);
  requirements.forEach((mode) => params.append("protection_requirements", mode));
  const query = params.size ? `?${params}` : "";
  return useQuery({
    queryKey: requirements.length
      ? [...hypermeshRenterHostsQueryKey(tenantId, catalogId), requirements]
      : hypermeshRenterHostsQueryKey(tenantId, catalogId),
    enabled: edgeOn && (enabled ?? Boolean(catalogId)),
    queryFn: async () => {
      const hosts = await hypermeshFetch<RenterHost[]>(`/api/v1/hypermesh/renter/hosts${query}`);
      // Older servers may ignore a new filter. Never display those hosts as
      // protection-qualified; server-side checkout remains authoritative.
      return hosts.filter((host) => requirements.every((mode) =>
        host.qualified_protection_modes?.includes(mode)
      ));
    },
  });
}

export function useHypermeshCatalog() {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: hypermeshCatalogQueryKey(tenantId),
    enabled: edgeOn,
    queryFn: () => hypermeshFetch<CatalogEntry[]>("/api/v1/hypermesh/catalog"),
  });
}

export function useHypermeshRenterCatalog() {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: ["hypermesh", "renter-catalog", tenantId] as const,
    enabled: edgeOn,
    queryFn: async () => {
      const rows = await hypermeshFetchAllowMissing<RenterCatalogEntry[]>(
        "/api/v1/hypermesh/renter/catalog"
      );
      return rows ?? [];
    },
  });
}

export function useHypermeshClasses(forEnrollment = false) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: forEnrollment ? [...hypermeshClassesQueryKey(tenantId), "enrollment"] : hypermeshClassesQueryKey(tenantId),
    enabled: edgeOn,
    queryFn: () =>
      hypermeshFetch<HardwareClass[]>(forEnrollment
        ? "/api/v1/hypermesh/host-org/classes" : "/api/v1/hypermesh/classes"),
  });
}

export function useHypermeshPathBDeviceRuns(
  deviceId: string | null,
  enabled: boolean
) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: hypermeshPathBDeviceRunsQueryKey(tenantId, deviceId),
    enabled: edgeOn && enabled && Boolean(deviceId),
    queryFn: () =>
      hypermeshFetch<PathBDeviceRuns>(
        `/api/v1/hypermesh/devices/${deviceId as string}/path-b/runs`
      ),
  });
}

export function useHypermeshPathBRun(runId: string | null, enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: hypermeshPathBRunQueryKey(tenantId, runId),
    enabled: edgeOn && enabled && Boolean(runId),
    queryFn: () =>
      hypermeshFetch<PathBRun>(
        `/api/v1/hypermesh/path-b/runs/${runId as string}`
      ),
  });
}

export function useHypermeshScorecards(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: ["hypermesh", "scorecards", tenantId] as const,
    enabled: edgeOn && enabled,
    queryFn: async () => {
      const rows = await hypermeshFetchAllowMissing<ScorecardRecord[]>(
        "/api/v1/hypermesh/scorecards"
      );
      return { items: rows ?? [], endpointMissing: rows === null };
    },
  });
}

export function useHypermeshPayouts(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: hypermeshPayoutsQueryKey(tenantId),
    enabled: edgeOn && enabled,
    queryFn: async () => {
      const rows = await hypermeshFetchAllowMissing<PayoutDue[]>(
        "/api/v1/hypermesh/payouts"
      );
      return { items: rows ?? [], endpointMissing: rows === null };
    },
  });
}

export function useCreateHypermeshLease(organizationId?: string | null) {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (body: {
      request_id?: string;
      kind: "p2_loaded_model" | "p1_hardware";
      // Plane resolves the current billing identity from verified authority.
      renter_user_id?: never;
      catalog_id?: string;
      class_id?: string;
      device_id?: string;
      purpose?: "renter" | "ir" | "service";
      protection_requirements?: ProtectionMode[];
      buyer_use?: "business" | "personal";
    }) => {
      const auth = getEdgeAuthSnapshot();
      if (!checkoutMayStart(auth) || (organizationId !== undefined &&
          (!organizationId || auth.organizationId !== organizationId || auth.tenantId !== tenantId))) {
        throw new Error(CHECKOUT_NEEDS_TENANT_SESSION);
      }
      try {
        return await hypermeshFetch<HypermeshLease>("/api/v1/hypermesh/leases", {
          method: "POST",
          body: JSON.stringify(body),
        });
      } catch (error) {
        const status = portalFetchStatus(error);
        const chargeRangeError =
          error instanceof Error &&
          /^Lease total (is below|exceeds) /.test(error.message);
        if ((status === 422 || status === 409) && !chargeRangeError) {
          throw new Error(HOST_LEASE_REJECT_COPY);
        }
        throw error;
      }
    },
    onSuccess: () => {
      toast.success("Lease opened.");
      void qc.invalidateQueries({ queryKey: ["accounting"] });
      void qc.invalidateQueries({ queryKey: hypermeshLeasesQueryKey(tenantId) });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Lease failed");
    },
  });
}

export function useCreateSellPause() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (body: { device_id: string; until?: string }) => {
      return hypermeshFetch<{ id: string; kind: string }>("/api/v1/hypermesh/jobs", {
        method: "POST",
        body: JSON.stringify({ kind: "sell_pause", ...body }),
      });
    },
    onSuccess: () => {
      toast.success("Sell pause requested");
      void qc.invalidateQueries({ queryKey: hypermeshHostsQueryKey(tenantId) });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Sell pause failed");
    },
  });
}

export function useCreateSellResume() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (body: { device_id: string }) => {
      return hypermeshFetch<{ id: string; kind: string }>("/api/v1/hypermesh/jobs", {
        method: "POST",
        // A pause that ends now; the plane sets the end time from its clock.
        body: JSON.stringify({ kind: "sell_pause", resume: true, ...body }),
      });
    },
    onSuccess: () => {
      toast.success("Resume selling requested");
      void qc.invalidateQueries({ queryKey: hypermeshHostsQueryKey(tenantId) });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Resume selling failed");
    },
  });
}

export function useRenewLease() {
  const { tenantId } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { leaseId: string; reservedHours?: number }) => {
      return hypermeshFetch<HypermeshLease>(
        `/api/v1/hypermesh/leases/${input.leaseId}/renew`,
        {
          method: "POST",
          body: JSON.stringify({
            reserved_hours: input.reservedHours ?? 1,
          }),
        }
      );
    },
    onSuccess: (_lease, input) => {
      toast.success("Lease renewed");
      void qc.invalidateQueries({ queryKey: hypermeshLeasesQueryKey(tenantId) });
      void qc.invalidateQueries({
        queryKey: [...hypermeshLeasesQueryKey(tenantId), input.leaseId],
      });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Renew failed");
    },
  });
}

export function useCompleteLease() {
  const { tenantId } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (leaseId: string) => {
      return hypermeshFetch<HypermeshLease>(
        `/api/v1/hypermesh/leases/${leaseId}/complete`,
        { method: "POST", body: JSON.stringify({}) }
      );
    },
    onSuccess: (_lease, leaseId) => {
      toast.success("Lease completed");
      void qc.invalidateQueries({ queryKey: hypermeshLeasesQueryKey(tenantId) });
      void qc.invalidateQueries({
        queryKey: [...hypermeshLeasesQueryKey(tenantId), leaseId],
      });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Complete failed");
    },
  });
}

export function useDeenrollDevice() {
  const { tenantId } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (deviceId: string) => {
      return hypermeshFetch<HostStatus>(
        `/api/v1/hypermesh/devices/${deviceId}/deenroll`,
        { method: "POST", body: JSON.stringify({}) }
      );
    },
    onSuccess: () => {
      toast.success("Box retired");
      void qc.invalidateQueries({ queryKey: hypermeshHostsQueryKey(tenantId) });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Retire failed");
    },
  });
}

export function useMintEnrollToken() {
  return useMutation({
    mutationFn: async (deviceId: string) => {
      return hypermeshFetch<{ enroll_token: string; role?: string }>(
        `/api/v1/hypermesh/devices/${deviceId}/enroll-token`,
        { method: "POST", body: JSON.stringify({}) }
      );
    },
    onError: (e: Error) => {
      toast.error(e.message || "Enroll token failed");
    },
  });
}

export function useCreateHostDevice() {
  const { tenantId } = useTenant();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: DeviceCreateBody) => {
      return hypermeshFetch<DeviceCreated>("/api/v1/hypermesh/devices", {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: hypermeshHostsQueryKey(tenantId) });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Register box failed");
    },
  });
}

export type ReceiptProvenance = {
  lease_id: string;
  billing_record_id: string | null;
  ruleset_version: string | null;
  throughput_map_version: string | null;
};

export function useReceiptProvenance(leaseId: string | null) {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled() && Boolean(leaseId);
  return useQuery({
    queryKey: ["hypermesh", "receipt-provenance", tenantId, leaseId],
    enabled,
    queryFn: () => hypermeshFetch<ReceiptProvenance>(
      `/api/v1/hypermesh/leases/${leaseId}/receipt-provenance`
    ),
  });
}

export function useHostPrivacy(deviceId: string) {
  const { tenantId } = useTenant();
  const { data: session } = useSession();
  const enabled = useEdgeQueryEnabled();
  const client = useQueryClient();
  const key = ["hypermesh", "privacy", tenantId, session?.accountSubject, deviceId] as const;
  const path = `/api/v1/hypermesh/devices/${encodeURIComponent(deviceId)}/private`;
  async function readChoice(url: string, init?: RequestInit) {
    const result = await hypermeshFetch<{ private: boolean }>(url, init);
    if (typeof result?.private !== "boolean") throw new Error("Missing host privacy setting");
    return result.private;
  }
  const choice = useQuery({
    queryKey: key,
    enabled,
    retry: false,
    queryFn: ({ signal }) => readChoice(path, { signal }),
  });
  const change = useMutation({
    mutationFn: (value: boolean) => readChoice(`${path}/${value}`, { method: "PUT" }),
    onSuccess: async (value) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, value);
      void client.invalidateQueries({ queryKey: ["hypermesh", "renter-hosts", tenantId] });
    },
    onError: () => void choice.refetch(),
  });
  return { choice, change };
}
