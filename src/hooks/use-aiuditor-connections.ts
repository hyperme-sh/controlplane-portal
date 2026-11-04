"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { hypermeshFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type AiuditorConnection = {
  id: string;
  tenant_id: string;
  kind: "host" | "provider";
  purpose: "lease" | "auditor";
  device_id: string | null;
  endpoint: string | null;
  credential_ref: string | null;
  lease_id: string | null;
  status: "pending" | "ready" | "disabled";
  created_at: string;
};

export type AiuditorGrant = {
  connection_id: string;
  lease_id: string;
  purpose: string;
  device_id: string;
  exp: string | null;
};

export const connectionsQueryKey = (tenantId: string | null) =>
  ["aiuditor", "connections", tenantId] as const;

export function useAiuditorConnections(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: connectionsQueryKey(tenantId),
    enabled: edgeOn && enabled,
    queryFn: () =>
      hypermeshFetch<AiuditorConnection[]>("/api/v1/aiuditor/connections"),
  });
}

export function useCreateConnection() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: (body: {
      kind: "host" | "provider";
      purpose: "lease" | "auditor";
      device_id?: string;
      endpoint?: string;
      credential?: string;
    }) =>
      hypermeshFetch<AiuditorConnection>("/api/v1/aiuditor/connections", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: connectionsQueryKey(tenantId),
      });
    },
  });
}

export function useAssignConnection() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: ({
      connectionId,
      leaseId,
    }: {
      connectionId: string;
      leaseId: string;
    }) =>
      hypermeshFetch<AiuditorConnection>(
        `/api/v1/aiuditor/connections/${connectionId}/assign`,
        {
          method: "POST",
          body: JSON.stringify({ lease_id: leaseId }),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: connectionsQueryKey(tenantId),
      });
    },
  });
}

export function useMintConnectionTicket() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: (connectionId: string) =>
      hypermeshFetch<AiuditorGrant>(
        `/api/v1/aiuditor/connections/${connectionId}/ticket`,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: connectionsQueryKey(tenantId),
      });
    },
  });
}
