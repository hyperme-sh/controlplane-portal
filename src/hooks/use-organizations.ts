"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { userServiceClient } from "@/lib/edge-openapi";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type OrganizationsListParams = {
  limit: number;
  offset: number;
  q?: string;
};

export const organizationsListQueryKey = (
  tenantId: string | null,
  params: OrganizationsListParams
) => ["organizations", "list", tenantId, params] as const;

export const organizationQueryKey = (
  tenantId: string | null,
  organizationId: string
) => ["organizations", "one", tenantId, organizationId] as const;

export function useOrganizationsList(params: OrganizationsListParams) {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  return useQuery({
    queryKey: organizationsListQueryKey(tenantId, params),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await userServiceClient().GET(
        "/api/v1/organizations",
        {
          params: {
            query: {
              limit: params.limit,
              offset: params.offset,
              q: params.q,
            },
          },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`organizations: ${response.status}`);
      if (!data) throw new Error("Missing organizations response");
      return { ...data, items: data.items ?? [] };
    },
  });
}

export function useOrganization(organizationId: string | null) {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled() && Boolean(organizationId);
  return useQuery({
    queryKey: organizationQueryKey(tenantId, organizationId ?? ""),
    enabled,
    queryFn: async () => {
      const { data, error, response } = await userServiceClient().GET(
        "/api/v1/organizations/{organization_id}",
        {
          params: {
            path: { organization_id: organizationId as string },
          },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`organization: ${response.status}`);
      return data;
    },
  });
}

export function useCreateOrganization() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (body: { legal_name: string }) => {
      const { data, error, response } = await userServiceClient().POST(
        "/api/v1/organizations",
        { body: { legal_name: body.legal_name } }
      );
      if (error) throw error;
      if (!response.ok)
        throw new Error(`create organization: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("Organization created");
      void qc.invalidateQueries({ queryKey: ["organizations"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to create organization");
    },
  });
}
