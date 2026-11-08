"use client";

import { publicSetting } from "@/lib/public-runtime-config";
import { useTenantSession } from "@/components/tenant-session-context";
import { useSession } from "next-auth/react";

import { useAuthTransport } from "@/lib/auth-transport-context";
import { useTenant } from "@/lib/tenant-context";

/** True when edge/microservice queries should run (OIDC session or API key + tenant). */
export function useEdgeQueryEnabled(options?: {
  /** Tenant directory list/create must run before a tenant is selected. */
  requireTenant?: boolean;
}): boolean {
  const requireTenant = options?.requireTenant ?? true;
  const { status } = useSession();
  const { tenantId } = useTenant();
  const { mode } = useAuthTransport();
  const { tokenKind } = useTenantSession();
  if (publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true" && requireTenant && tokenKind !== "tenant_session") return false;
  if (requireTenant && !tenantId) return false;
  return mode === "oidc" && status === "authenticated";
}
