"use client";

import { useSession } from "next-auth/react";

import { useAuthTransport } from "@/lib/auth-transport-context";
import { useTenant } from "@/lib/tenant-context";

/** True when gateway/microservice queries should run (OIDC session or API key + tenant). */
export function useGatewayQueryEnabled(): boolean {
  const { status } = useSession();
  const { tenantId } = useTenant();
  const { mode, apiKey } = useAuthTransport();
  if (!tenantId) return false;
  if (mode === "oidc") return status === "authenticated";
  return mode === "api_key" && Boolean(apiKey?.trim());
}
