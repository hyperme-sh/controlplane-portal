"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { hypermeshFetch } from "@/lib/portal-fetch";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type AiuditorApproval = {
  id: string;
  tenant_id: string;
  lease_id: string | null;
  connection_id: string | null;
  purpose: string;
  who: string;
  why: "completion" | "tool" | "lease";
  prompt_class: string | null;
  status: "held" | "allowed" | "denied" | "timed_out";
  decision: "allow_once" | "allow_session" | "deny" | null;
  resolved_by: string | null;
  created_at: string;
  expires_at: string;
  resolved_at: string | null;
};

export const approvalsQueryKey = (tenantId: string | null) =>
  ["aiuditor", "approvals", tenantId] as const;

export function useAiuditorApprovals(enabled: boolean) {
  const { tenantId } = useTenant();
  const edgeOn = useEdgeQueryEnabled();
  return useQuery({
    queryKey: approvalsQueryKey(tenantId),
    enabled: edgeOn && enabled,
    queryFn: () =>
      hypermeshFetch<AiuditorApproval[]>("/api/v1/aiuditor/approvals?status=held"),
  });
}

export function useResolveApproval() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: ({
      approvalId,
      decision,
    }: {
      approvalId: string;
      decision: "allow_once" | "allow_session" | "deny";
    }) =>
      hypermeshFetch<AiuditorApproval>(
        `/api/v1/aiuditor/approvals/${approvalId}/resolve`,
        {
          method: "POST",
          body: JSON.stringify({ decision }),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: approvalsQueryKey(tenantId) });
    },
  });
}
