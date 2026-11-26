"use client";

import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { publicSetting } from "@/lib/public-runtime-config";
import { useTenant, validTenantId } from "@/lib/tenant-context";

type Destination = { id: string; name: string } & ({ url: string } | { switchScope: true });

export function TenantLoginPicker() {
  const { data: session } = useSession();
  const { tenantId, setTenantId } = useTenant();
  const { data, isError } = useQuery<Destination[]>({
    queryKey: ["enterable-tenant-logins", session?.accessToken],
    enabled: Boolean(session?.accessToken),
    queryFn: async ({ signal }) => {
      const result = await fetch("/api/enterable-tenants", { cache: "no-store", signal });
      if (!result.ok) throw new Error("Tenant discovery unavailable");
      return result.json();
    },
  });
  if (isError || !session?.accessToken || !data?.length) return null;
  const scopedTenant = data.find(row => row.id === tenantId && "switchScope" in row);
  return <select aria-label="Switch tenant" value={scopedTenant?.id ?? publicSetting("NEXT_PUBLIC_LOGIN_TENANT_ID") ?? ""}
    onChange={event => {
      const selected = data.find(row => row.id === event.target.value);
      if (!selected) return;
      if ("url" in selected) window.location.assign(selected.url);
      else if (selected.switchScope && validTenantId(selected.id)) setTenantId(selected.id);
    }}>
    <option value="" hidden>Choose a workspace</option>
    {data.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
  </select>;
}
