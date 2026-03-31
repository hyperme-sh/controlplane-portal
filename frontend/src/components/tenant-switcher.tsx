"use client";

import { useTenant } from "@/lib/tenant-context";
import { useQueryClient } from "@tanstack/react-query";

/** Demo tenant list until user-service wiring; replace with SDK fetch. */
const DEMO_TENANTS = [
  { id: "00000000-0000-0000-0000-000000000001", label: "Demo tenant A" },
  { id: "00000000-0000-0000-0000-000000000002", label: "Demo tenant B" },
];

export function TenantSwitcher() {
  const { tenantId, setTenantId } = useTenant();
  const queryClient = useQueryClient();

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-neutral-500">Tenant</span>
      <select
        className="rounded border border-neutral-300 bg-white px-2 py-1 dark:border-neutral-600 dark:bg-neutral-900"
        value={tenantId ?? ""}
        onChange={(e) => {
          const v = e.target.value || null;
          setTenantId(v);
          void queryClient.invalidateQueries();
        }}
      >
        <option value="">Select…</option>
        {DEMO_TENANTS.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
    </label>
  );
}
