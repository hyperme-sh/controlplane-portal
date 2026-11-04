"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { hypermeshFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import type { AiuditorContractViolation } from "./use-aiuditor-contracts";
import { contractsQueryKey } from "./use-aiuditor-contracts";
import { useEdgeQueryEnabled } from "./use-query-enabled";

export const violationsQueryKey = (tenantId: string | null) =>
  ["aiuditor", "violations", tenantId] as const;

export function useAiuditorViolations(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: violationsQueryKey(tenantId),
    enabled: edgeOn && enabled,
    queryFn: () =>
      hypermeshFetch<AiuditorContractViolation[]>("/api/v1/aiuditor/violations"),
  });
}

export function useFileViolation() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: ({
      contractId,
      kind,
      action,
      reason,
    }: {
      contractId: string;
      kind: "term" | "cert_fail" | "policy_deny" | "abuse";
      action?: "suspend" | "stop" | "refund";
      reason?: string;
    }) =>
      hypermeshFetch<AiuditorContractViolation>(
        `/api/v1/aiuditor/contracts/${contractId}/violations`,
        {
          method: "POST",
          body: JSON.stringify({ kind, action, reason }),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: violationsQueryKey(tenantId),
      });
      void queryClient.invalidateQueries({
        queryKey: contractsQueryKey(tenantId),
      });
    },
  });
}
