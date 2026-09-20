"use client";

import {
  ActiveLeasesTable,
  CatalogStrip,
  KeysPreview,
  RecentErrors,
  SpendSummary,
} from "@/app/dashboard/hypermesh/components/renter-panels";
import { useApiKeysList } from "@/hooks/use-api-keys";
import { useHypermeshCatalog, useHypermeshLeases } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function RenterHome() {
  const { data: controls } = usePortalControls();
  const catalog = useHypermeshCatalog();
  const leases = useHypermeshLeases(Boolean(controls?.can_see_leases));
  const keys = useApiKeysList();
  const keyRows = (Array.isArray(keys.data) ? keys.data : []).filter(
    (key) => key.purpose !== "ir"
  );

  return (
    <div className="space-y-6">
      <header>
        <h1>Renter</h1>
        <p className="hm-muted mt-1 text-sm">
          Hypermesh / Hyperme.sh catalog, leases, and keys. Customer price only.
        </p>
      </header>
      <section className="hm-panel" aria-labelledby="hm-renter-catalog">
        <h2 id="hm-renter-catalog">Catalog</h2>
        {catalog.isLoading ? (
          <p className="hm-muted text-sm">Loading catalog</p>
        ) : (
          <CatalogStrip entries={catalog.data ?? []} />
        )}
      </section>
      <section className="hm-panel" aria-labelledby="hm-renter-leases">
        <h2 id="hm-renter-leases">Active leases</h2>
        {leases.isLoading ? (
          <p className="hm-muted text-sm">Loading leases</p>
        ) : (
          <ActiveLeasesTable leases={leases.data ?? []} />
        )}
      </section>
      <section className="hm-panel" aria-labelledby="hm-renter-spend">
        <h2 id="hm-renter-spend">Spend</h2>
        <SpendSummary leases={leases.data ?? []} />
      </section>
      <section className="hm-panel" aria-labelledby="hm-renter-keys">
        <h2 id="hm-renter-keys">Keys</h2>
        <KeysPreview keys={keyRows} />
      </section>
      <section className="hm-panel" aria-labelledby="hm-renter-errors">
        <h2 id="hm-renter-errors">Recent errors</h2>
        <RecentErrors leases={leases.data ?? []} />
      </section>
    </div>
  );
}
