"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { buildEdgeHeaders } from "@/lib/edge-headers";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { getUserServiceBaseUrl } from "@/lib/service-urls";
import { useTenant } from "@/lib/tenant-context";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type OrganizationIdpLink = {
  id: string;
  tenant_id: string;
  organization_id: string;
  provider: string;
  external_key: string;
};

async function userServiceFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(buildEdgeHeaders(getEdgeAuthSnapshot()));
  if (init?.body) headers.set("Content-Type", "application/json");
  const extra = new Headers(init?.headers);
  extra.forEach((value, key) => headers.set(key, value));
  return fetch(`${getUserServiceBaseUrl()}${path}`, { ...init, headers });
}

async function errorDetail(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string" && body.detail) return body.detail;
  } catch {
    // The status line is enough when the body is empty.
  }
  return `${fallback}: ${response.status}`;
}

export function useOrganizationIdpLinks(organizationId: string | null) {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled() && Boolean(organizationId);
  return useQuery({
    queryKey: ["organizations", "idp-links", tenantId, organizationId],
    enabled,
    queryFn: async () => {
      const response = await userServiceFetch(
        `/api/v1/organizations/${organizationId}/idp-links`
      );
      if (!response.ok) throw new Error(await errorDetail(response, "identity links"));
      return (await response.json()) as { items: OrganizationIdpLink[] };
    },
  });
}

export function useLinkOrganizationIdp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      organizationId: string;
      provider: string;
      externalKey: string;
    }) => {
      const response = await userServiceFetch(
        `/api/v1/organizations/${body.organizationId}/idp-links`,
        {
          method: "POST",
          body: JSON.stringify({
            provider: body.provider,
            external_key: body.externalKey,
          }),
        }
      );
      if (!response.ok) throw new Error(await errorDetail(response, "link"));
      return (await response.json()) as OrganizationIdpLink;
    },
    onSuccess: () => {
      toast.success("Identity provider linked");
      void qc.invalidateQueries({ queryKey: ["organizations", "idp-links"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to link identity provider");
    },
  });
}

export function useUnlinkOrganizationIdp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { organizationId: string; linkId: string }) => {
      const response = await userServiceFetch(
        `/api/v1/organizations/${body.organizationId}/idp-links/${body.linkId}`,
        { method: "DELETE" }
      );
      if (!response.ok) throw new Error(await errorDetail(response, "unlink"));
    },
    onSuccess: () => {
      toast.success("Identity provider unlinked");
      void qc.invalidateQueries({ queryKey: ["organizations", "idp-links"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to unlink identity provider");
    },
  });
}
