"use client";

import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";

import { useAuthTransport } from "@/lib/auth-transport-context";
import { panopticonGateway } from "@/lib/gateway-openapi";
import { useTenant } from "@/lib/tenant-context";

export const accountMeQueryKey = ["account", "me"] as const;

export function useAccountMe() {
  const { status } = useSession();
  const { tenantId } = useTenant();
  const { mode, apiKey, m2mAccessToken } = useAuthTransport();

  const enabled =
    (mode === "oidc" && status === "authenticated") ||
    (mode === "api_key" && Boolean(apiKey?.trim()) && Boolean(tenantId)) ||
    (mode === "client_credentials" &&
      Boolean(m2mAccessToken?.trim()) &&
      Boolean(tenantId));

  return useQuery({
    queryKey: [...accountMeQueryKey, mode, tenantId],
    enabled,
    queryFn: async () => {
      const { data, error, response } = await panopticonGateway.GET(
        "/api/v1/account/me"
      );
      if (error) throw error;
      if (!response.ok)
        throw new Error(`account/me: ${response.status}`);
      return data;
    },
  });
}

/** Tenant or platform roles that may manage API keys / admin tools in the console. */
export function canManageApiKeys(
  roleName: string | null | undefined
): boolean {
  if (!roleName) return false;
  const n = roleName.toLowerCase();
  return n === "admin" || n === "host";
}
