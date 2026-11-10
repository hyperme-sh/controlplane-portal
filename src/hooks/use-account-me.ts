"use client";

import { useSession } from "next-auth/react";
import { useTenantSession } from "@/components/tenant-session-context";
import { useQuery } from "@tanstack/react-query";

import { useAuthTransport } from "@/lib/auth-transport-context";
import { legacyEdgeClient } from "@/lib/legacy-openapi";
import { userServiceClient } from "@/lib/edge-openapi";
import { PortalFetchError } from "@/lib/portal-fetch";
import { publicSetting } from "@/lib/public-runtime-config";
import type { components } from "@/lib/schema/spanopticon-api";
import type { components as Legacy } from "@/lib/schema/legacy-monolith-api";
import { useTenant } from "@/lib/tenant-context";
import { useEdgeQueryEnabled } from "./use-query-enabled";

export const accountMeQueryKey = ["account", "me"] as const;

// Core identity comes from User. Older presentation fields are absent when the
// owner does not supply them; they never grant scoped console permissions.
export type AccountProfile = Omit<components["schemas"]["user__UserResponse"], "tenant_id"> & { tenant_id?: string | null } &
  Partial<Pick<Legacy["schemas"]["MeResponseDto"], "role" | "keycloak_sub" | "subscription" | "image_url">>;

export function useAccountMe() {
  const { data: session } = useSession();
  const tenantSession = useTenantSession();
  const { tenantId } = useTenant();
  const { mode } = useAuthTransport();

  const scoped = publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true";
  const enabled = useEdgeQueryEnabled({ requireTenant: scoped });

  const query = useQuery({
    queryKey: [...accountMeQueryKey, mode, tenantId, scoped ? tenantSession.accessToken : session?.accessToken ?? null],
    enabled,
    queryFn: async (): Promise<AccountProfile> => {
      if (scoped) {
        const { data, error, response } = await userServiceClient().GET("/api/v1/me/profile");
        if (error || !response.ok) throw new PortalFetchError(
          response.status === 404 ? "Active tenant profile unavailable" : `Tenant profile: ${response.status}`,
          response.status,
        );
        if (!data) throw new Error("Missing tenant profile response");
        return data;
      }
      const { data, error, response } = await legacyEdgeClient().GET(
        "/api/v1/account/me"
      );
      if (error) throw error;
      if (!response.ok)
        throw new Error(`account/me: ${response.status}`);
      if (!data) throw new Error("Missing account response");
      return data;
    },
  });
  return { ...query, data: enabled && query.isSuccess ? query.data : undefined };
}

/** Tenant or platform roles that may manage API keys / admin tools in the console. */
export function canManageApiKeys(
  roleName: string | null | undefined
): boolean {
  if (!roleName) return false;
  const n = roleName.toLowerCase();
  return n === "admin" || n === "host";
}
