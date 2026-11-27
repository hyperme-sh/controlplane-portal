"use client";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { useTenant } from "@/lib/tenant-context";
import { useSelectedKeyScope } from "@/components/configured-scope-sync";
import { useTenantSession } from "@/components/tenant-session-context";
import { accountingClient } from "@/lib/accounting-client";

export function useAccountingScope() {
  const { tenantId } = useTenant();
  const organization = useSelectedKeyScope();
  const { data: session } = useSession();
  const tenant = useTenantSession();
  const organizationId = organization && organization !== "network" ? organization : null;
  const enabled = Boolean(tenantId && organizationId && session?.accountSubject &&
    tenant.tokenKind === "tenant_session" && tenant.accessToken && !tenant.switching && !tenant.switchError);
  return { tenantId, organizationId, subject: session?.accountSubject, enabled };
}

export function useAccountingCapabilities(enabled = true) {
  const scope = useAccountingScope();
  const query = useQuery({
    queryKey: ["accounting", scope.tenantId, scope.organizationId, scope.subject, "capabilities"],
    enabled: enabled && scope.enabled, retry: false, staleTime: 0,
    queryFn: ({signal}) => accountingClient.capabilities(scope.tenantId!, scope.organizationId!, signal),
  });
  return { ...query, data: enabled && scope.enabled && query.isSuccess ? query.data : undefined, scope };
}

export function useAccountingBalances() {
  const capabilities = useAccountingCapabilities();
  const { scope } = capabilities;
  const units = capabilities.data?.operations.includes("balance") ? capabilities.data.units : [];
  const query = useQuery({
    queryKey: ["accounting", scope.tenantId, scope.organizationId, scope.subject, "balances", units],
    enabled: scope.enabled && units.length > 0, retry: false,
    queryFn: ({signal}) => Promise.all(units.map(unit => accountingClient.balance(scope.tenantId!, scope.organizationId!, unit, signal))),
  });
  return { ...query, data: scope.enabled && capabilities.data && query.isSuccess ? query.data : undefined, capabilities };
}
