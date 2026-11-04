"use client";

import Link from "next/link";

import {
  ActiveLeasesTable,
  CatalogStrip,
  HostsTable,
  KeysPreview,
  RecentErrors,
  SpendSummary,
} from "@/app/dashboard/hypermesh/components/renter-panels";
import { canStartRenterCheckout } from "@/app/dashboard/hypermesh/role";
import { useApiKeysList } from "@/hooks/use-api-keys";
import {
  useHypermeshCatalog,
  useHypermeshLeases,
  useHypermeshRenterHosts,
} from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function RenterHome() {
  const { data: controls } = usePortalControls();
  const canBrowseHosts = canStartRenterCheckout(controls);
  const catalog = useHypermeshCatalog();
  const hosts = useHypermeshRenterHosts(null, canBrowseHosts);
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
      {canBrowseHosts && (
        <section className="hm-panel" aria-labelledby="hm-renter-hosts">
          <h2 id="hm-renter-hosts">Hosts</h2>
          {hosts.isLoading ? (
            <p className="hm-muted text-sm">Loading hosts</p>
          ) : (
            <HostsTable hosts={hosts.data ?? []} />
          )}
          <p className="mt-3">
            <Link href="/dashboard/hypermesh/renter/hosts">Open hosts</Link>
            {" · "}
            <Link href="/dashboard/hypermesh/renter/hardware">Your Model</Link>
            <Link href="/dashboard/hypermesh/renter/models">Private models</Link>
            {" · "}
            <Link href="/dashboard/hypermesh/renter/access">Call your lease</Link>
          </p>
        </section>
      )}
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
