"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { getMarketplaceTenantId } from "@/lib/hypermesh-marketplace";
import { useTenant } from "@/lib/tenant-context";

export function useMarketplaceSelection() {
  const { status } = useSession();
  const { tenantId, setTenantId } = useTenant();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (status !== "authenticated" || tenantId) return;
    let active = true;
    setError(null);
    void getMarketplaceTenantId().then(id => {
      if (active) setTenantId(id);
    }).catch(() => {
      if (active) setError("The network configuration could not be loaded. Please reload this page.");
    });
    return () => { active = false; };
  }, [status, tenantId, setTenantId]);
  return { tenantId, error };
}
