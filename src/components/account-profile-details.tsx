"use client";

import type { ReactNode } from "react";
import { useAccountMe } from "@/hooks/use-account-me";
import { portalFetchStatus } from "@/lib/portal-fetch";

function FieldRow({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="grid gap-1 sm:grid-cols-[11rem_1fr] sm:items-baseline">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium break-all">{value}</dd>
    </div>
  );
}

export function AccountProfileDetails() {
  const account = useAccountMe();
  return account.isLoading ? (
    <p className="text-sm text-muted-foreground">Loading…</p>
  ) : account.isError ? (
    <p className="text-sm text-destructive">
      {portalFetchStatus(account.error) === 404
        ? "No tenant profile is available in this scope."
        : "Account details could not be loaded."}
    </p>
  ) : !account.isFetched && !account.data ? (
    <p className="text-sm text-muted-foreground">
      Account details are unavailable for this auth session.
    </p>
  ) : account.data ? (
    <dl className="space-y-2 text-sm">
      <FieldRow label="Name" value={`${account.data.first_name} ${account.data.last_name}`.trim() || "—"} />
      <FieldRow label="Email" value={account.data.email} />
      <FieldRow
        label="Role"
        value={account.data.role?.name ?? account.data.role_id ?? "—"}
      />
      <FieldRow label="Account id" value={account.data.id} />
      <FieldRow
        label="Active"
        value={account.data.is_active ? "Yes" : "No"}
      />
      <FieldRow
        label="Keycloak subject"
        value={account.data.keycloak_sub ?? "—"}
      />
    </dl>
  ) : (
    <p className="text-sm text-muted-foreground">
      No account payload returned.
    </p>
  );
}
