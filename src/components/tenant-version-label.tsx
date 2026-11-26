"use client";

import { useTenant } from "@/lib/tenant-context";

export function TenantVersionLabel({
  versions,
  landingTenantId,
}: {
  versions: Record<string, string>;
  landingTenantId?: string;
}) {
  const { initialized, tenantId } = useTenant();
  const id = initialized ? tenantId : landingTenantId;
  const key = id?.toLowerCase();
  const version = key && Object.hasOwn(versions, key) ? versions[key] : undefined;
  return version ? <p className="text-muted-foreground">Tenant version {version}</p> : null;
}
