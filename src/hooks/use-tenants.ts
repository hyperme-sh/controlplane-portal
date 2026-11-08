"use client";

import { useSession } from "next-auth/react";
import { publicSetting } from "@/lib/public-runtime-config";
import { getUserServiceBaseUrl } from "@/lib/service-urls";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { edgeClient } from "@/lib/edge-openapi";
import type { components } from "@/lib/schema/spanopticon-api";

import { useEdgeQueryEnabled } from "./use-query-enabled";

export type TenantRow = components["schemas"]["TenantDto"];
export type CreateTenantBody = components["schemas"]["CreateTenantDto"];

export const tenantsListQueryKey = ["tenants", "list"] as const;
export const hostMainDomainQueryKey = [
  "app-configuration",
  "host-main-domain",
] as const;

const TENANT_LIST_LIMIT = 100;

export function useTenantsList() {
  const enabled = useEdgeQueryEnabled({ requireTenant: false });
  const { data: session } = useSession();
  const configured = publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true";
  return useQuery({
    queryKey: configured ? [...tenantsListQueryKey, session?.accessToken ?? null] : tenantsListQueryKey,
    enabled: enabled && (!configured || Boolean(session?.accessToken)),
    queryFn: async () => {
      if (configured) {
        const response = await fetch(`${getUserServiceBaseUrl()}/api/v1/authority/contexts`, { headers: { Authorization: `Bearer ${session!.accessToken}` }, cache: "no-store" });
        if (!response.ok) throw new Error(`Current contexts: ${response.status}`);
        const result = await response.json() as { tenants: TenantRow[] };
        if (!Array.isArray(result.tenants)) throw new Error("Invalid context response");
        return { tenants: result.tenants };
      }
      const { data, error, response } = await edgeClient().GET(
        "/api/v1/tenants/",
        {
          params: { query: { skip: 0, limit: TENANT_LIST_LIMIT } },
        }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`tenants: ${response.status}`);
      return data;
    },
  });
}

export function useHostMainDomain(enabled: boolean) {
  return useQuery({
    queryKey: hostMainDomainQueryKey,
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error, response } = await edgeClient().GET(
        "/api/v1/app_configuration/"
      );
      if (error) throw error;
      if (!response.ok)
        throw new Error(`app_configuration: ${response.status}`);
      return data.host_main_domain || "fsrapp.com";
    },
  });
}

export function useCreateTenant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateTenantBody) => {
      const { data, error, response } = await edgeClient().POST(
        "/api/v1/tenants/",
        { body }
      );
      if (error) throw error;
      if (!response.ok) throw new Error(`create tenant: ${response.status}`);
      return data;
    },
    onSuccess: () => {
      toast.success("Tenant created");
      void qc.invalidateQueries({ queryKey: tenantsListQueryKey });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to create tenant");
    },
  });
}

export function subdomainLabelToFqdn(
  raw: string,
  hostMainDomain: string
): string {
  const host = hostMainDomain.trim().toLowerCase();
  let label = raw.trim().toLowerCase();
  const suffix = `.${host}`;
  if (label.endsWith(suffix)) {
    label = label.slice(0, -suffix.length);
  }
  return `${label}.${host}`;
}
