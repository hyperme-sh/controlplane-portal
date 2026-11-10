"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { legacyAclServiceClient } from "@/lib/legacy-openapi";
import type { components } from "@/lib/schema/legacy-monolith-api";
import {
  safeErrorMessage,
  type SociACLDecision,
  type SociACLShareLinkOwnerView,
} from "@/lib/sociacl-helpers";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type SociACLEvaluateRequest =
  components["schemas"]["SociACLEvaluateRequest"];
export type SociACLShareLinkCreate =
  components["schemas"]["SociACLShareLinkCreate"];
export type { SociACLDecision, SociACLShareLinkOwnerView };

export const aclPoliciesQueryKey = (tenantId: string | null) =>
  ["acl", "policies", tenantId] as const;

export const sociaclSharesQueryKey = (tenantId: string | null) =>
  ["acl", "sociacl-shares", tenantId] as const;

export function useAclPolicies() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: aclPoliciesQueryKey(tenantId),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await legacyAclServiceClient().GET(
        "/api/v1/acl/policies"
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`acl policies: ${response.status}`);
      return data;
    },
  });
}

export function useCreateAclPolicy() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (body: { ptype: string; rule: string[] }) => {
      const { data, error, response } = await legacyAclServiceClient().POST(
        "/api/v1/acl/policies",
        { body }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`create policy: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("Policy saved");
      void qc.invalidateQueries({ queryKey: aclPoliciesQueryKey(tenantId) });
    },
    onError: (e: Error) =>
      toast.error(safeErrorMessage(e, "Policy save failed")),
  });
}

export function useSociaclShares() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: sociaclSharesQueryKey(tenantId),
    enabled,
    queryFn: async (): Promise<SociACLShareLinkOwnerView[]> => {
      const { data, error, response } = await legacyAclServiceClient().GET("/api/v1/acl/sociacl/shares");
      if (error) throw error;
      if (!response.ok || !data) throw new Error(`sociacl shares: ${response.status}`);
      return data;
    },
  });
}

export function useCreateSociaclShare() {
  const qc = useQueryClient();
  const { tenantId } = useTenant();
  return useMutation({
    mutationFn: async (body: SociACLShareLinkCreate) => {
      const { data, error, response } = await legacyAclServiceClient().POST(
        "/api/v1/acl/sociacl/shares",
        { body }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`create share: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("Share created");
      void qc.invalidateQueries({ queryKey: sociaclSharesQueryKey(tenantId) });
    },
    onError: (e: Error) =>
      toast.error(safeErrorMessage(e, "Share create failed")),
  });
}

/** Requires a valid share token from ``POST /acl/sociacl/shares``. */
export function useSociaclEvaluate() {
  return useMutation({
    mutationFn: async (body: SociACLEvaluateRequest) => {
      const { data, error, response } = await legacyAclServiceClient().POST(
        "/api/v1/acl/sociacl/evaluate",
        { body }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`evaluate: ${response.status}`);
      return data as SociACLDecision;
    },
    onError: (e: Error) =>
      toast.error(safeErrorMessage(e, "Evaluate failed")),
  });
}
