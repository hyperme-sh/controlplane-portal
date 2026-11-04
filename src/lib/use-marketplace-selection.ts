"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { getMarketplaceTenantId } from "@/lib/hypermesh-marketplace";
import { useTenant } from "@/lib/tenant-context";

/** Operator pages always use the configured network; dashboard selection stays optional. */
export function useMarketplaceSelection(requireMarketplace = false) {
  const { status } = useSession();
  const { tenantId, setTenantId } = useTenant();
  const [marketplace, setMarketplace] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (status !== "authenticated" || (!requireMarketplace && tenantId) || marketplace) return;
    let active = true;
    setError(null);
    void getMarketplaceTenantId().then(id => {
      if (active) setMarketplace(id);
    }).catch(() => {
      if (active) setError("The network configuration could not be loaded. Please reload this page.");
    });
    return () => { active = false; };
  }, [status, tenantId, requireMarketplace, marketplace]);
  useEffect(() => {
    if (status === "authenticated" && marketplace &&
        (requireMarketplace || !tenantId) && tenantId !== marketplace) {
      setTenantId(marketplace);
    }
  }, [status, marketplace, tenantId, requireMarketplace, setTenantId]);
  return { tenantId, error, ready: !requireMarketplace || (marketplace !== null && marketplace === tenantId) };
}
