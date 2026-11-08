"use client";

import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { publicSetting } from "@/lib/public-runtime-config";

type Destination = { id: string; name: string; url: string };

export function TenantLoginPicker() {
  const { data: session } = useSession();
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
  return <select aria-label="Switch tenant" value={publicSetting("NEXT_PUBLIC_LOGIN_TENANT_ID") ?? ""}
    onChange={event => {
      const selected = data.find(row => row.id === event.target.value);
      if (selected) window.location.assign(selected.url);
    }}>
    <option value="" hidden>Choose a workspace</option>
    {data.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
  </select>;
}
