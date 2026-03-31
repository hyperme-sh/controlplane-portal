"use client";

import { useTenant } from "@/lib/tenant-context";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useQueryClient } from "@tanstack/react-query";

/** Demo tenant list until wired to user/tenant APIs. */
const DEMO_TENANTS = [
  { id: "00000000-0000-0000-0000-000000000001", label: "Demo tenant A" },
  { id: "00000000-0000-0000-0000-000000000002", label: "Demo tenant B" },
];

export function TenantSwitcher() {
  const { tenantId, setTenantId } = useTenant();
  const queryClient = useQueryClient();

  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Tenant</span>
      <Select
        value={tenantId ?? "__none__"}
        onValueChange={(v) => {
          setTenantId(v === "__none__" ? null : v);
          void queryClient.invalidateQueries();
        }}
      >
        <SelectTrigger className="w-[200px]">
          <SelectValue placeholder="Select…" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">Select…</SelectItem>
          {DEMO_TENANTS.map((t) => (
            <SelectItem key={t.id} value={t.id}>
              {t.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
