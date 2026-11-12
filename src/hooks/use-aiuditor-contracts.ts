"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { hypermeshFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type AiuditorContractParty = {
  role: string;
  subject: string;
};

export type AiuditorContract = {
  id: string;
  tenant_id: string;
  parties: AiuditorContractParty[];
  meters: string[];
  rail?: string | null;
  accounting_backend?: "internal" | "none" | "http";
  accounting_ref?: string | null;
  until: string;
  dispute_tip: string | null;
  connection_id: string | null;
  lease_id: string | null;
  status: "draft" | "signed" | "suspended";
  signed_by: string | null;
  created_at: string;
  signed_at: string | null;
};

export const contractsQueryKey = (tenantId: string | null) =>
  ["aiuditor", "contracts", tenantId] as const;

export function useAiuditorContracts(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: contractsQueryKey(tenantId),
    enabled: edgeOn && enabled,
    queryFn: () =>
      hypermeshFetch<AiuditorContract[]>("/api/v1/aiuditor/contracts"),
  });
}

export function useCreateContract() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: (body: {
      parties: AiuditorContractParty[];
      meters: string[];
      accounting_backend?: "internal" | "none" | "http";
      accounting_ref?: string;
      until: string;
      dispute_tip?: string;
    }) =>
      hypermeshFetch<AiuditorContract>("/api/v1/aiuditor/contracts", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: contractsQueryKey(tenantId) });
    },
  });
}

export function useEvaluateContract() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: (contractId: string) =>
      hypermeshFetch<AiuditorContractViolation[]>(
        `/api/v1/aiuditor/contracts/${contractId}/evaluate`,
        { method: "POST" }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: contractsQueryKey(tenantId) });
      void queryClient.invalidateQueries({
        queryKey: ["aiuditor", "violations", tenantId],
      });
    },
  });
}

export type AiuditorContractViolation = {
  id: string;
  tenant_id?: string;
  contract_id: string;
  lease_id?: string | null;
  kind: string;
  action: string;
  reason: string | null;
  created_at?: string;
};

export function useSignContract() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: (contractId: string) =>
      hypermeshFetch<AiuditorContract>(
        `/api/v1/aiuditor/contracts/${contractId}/sign`,
        { method: "POST" }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: contractsQueryKey(tenantId) });
    },
  });
}
