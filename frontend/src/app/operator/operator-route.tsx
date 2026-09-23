"use client";

import { useSession } from "next-auth/react";

import { useTenantSession } from "@/components/tenant-session-context";
import {
  OperatorConsole,
  type OperatorScreen,
} from "@/app/operator/operator-console";
import { useTenantsList } from "@/hooks/use-tenants";
import { consoleAllowed, permissionsFromJwt } from "@/lib/operator/access";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { useTenant } from "@/lib/tenant-context";

export function OperatorRoute({
  screen,
  pluginId,
}: {
  screen: OperatorScreen;
  pluginId?: string;
}) {
  const { status } = useSession();
  const { switching, switchError } = useTenantSession();
  const { tenantId, setTenantId } = useTenant();
  const { data: tenantPage } = useTenantsList();
  const snap = getEdgeAuthSnapshot();
  const sessionToken =
    snap.tokenKind === "tenant_session" ? snap.accessToken : null;
  const claims = permissionsFromJwt(sessionToken);
  const tenants =
    tenantPage?.tenants
      ?.filter((tenant) => Boolean(tenant.id))
      .map((tenant) => ({
        id: tenant.id as string,
        name: tenant.name || tenant.id || "Tenant",
      })) ?? [];

  if (status === "loading" || switching) {
    return <p>Checking operator:console</p>;
  }
  if (switchError) {
    return <p role="alert">{switchError}</p>;
  }
  if (!tenantId || !sessionToken) {
    return (
      <OperatorConsole
        screen="home"
        claims={[]}
        gate="pending"
        tenants={tenants.length ? tenants : undefined}
        onPickTenant={setTenantId}
      />
    );
  }
  if (!consoleAllowed(claims)) {
    return <OperatorConsole screen={screen} claims={[]} gate="closed" />;
  }
  return (
    <OperatorConsole
      screen={screen}
      pluginId={pluginId}
      claims={claims}
      gate="open"
      tenants={tenants.length ? tenants : [{ id: tenantId, name: tenantId }]}
      initialTenantId={tenantId}
      onPickTenant={(id) => {
        setTenantId(id);
      }}
    />
  );
}
