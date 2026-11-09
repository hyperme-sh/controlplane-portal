"use client";

import { useState } from "react";

import { mergeCertifiedHosts } from "@/app/dashboard/hypermesh/certified-map";
import { HostsTable, ModelCards } from "@/app/dashboard/hypermesh/components/renter-panels";
import { canStartRenterCheckout } from "@/app/dashboard/hypermesh/role";
import {
  useHypermeshCatalog,
  useHypermeshRenterCatalog,
  useHypermeshRenterHosts,
} from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function RenterCatalogPage() {
  const { data: controls } = usePortalControls();
  const canBrowse = canStartRenterCheckout(controls);
  const catalog = useHypermeshCatalog();
  const renterCatalog = useHypermeshRenterCatalog();
  const hosts = useHypermeshRenterHosts(null, canBrowse);
  const entries = mergeCertifiedHosts(catalog.data ?? [], renterCatalog.data ?? []);
  const [selectedHostId, setSelectedHostId] = useState<string | null>(null);
  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <header>
        <h1>Catalog</h1>
        <p className="hm-muted mt-1 text-sm">
          Compare models, hourly prices, and certified hosts.
        </p>
      </header>
      {catalog.isLoading ? (
        <p className="hm-muted text-sm">Loading catalog</p>
      ) : catalog.isError ? (
        <p role="alert">We couldn’t load the catalog. <button className="hm-btn" onClick={() => void catalog.refetch()}>Retry</button></p>
      ) : (
        <ModelCards
          entries={entries}
          hosts={hosts.data ?? []}
          selectedHostId={selectedHostId}
          selectedCatalogId={selectedCatalogId}
          onSelectHost={setSelectedHostId}
          onSelectCatalog={setSelectedCatalogId}
        />
      )}
      {canBrowse ? (
        <section className="hm-panel" aria-labelledby="hm-catalog-hosts">
          <h2 id="hm-catalog-hosts">Hosts</h2>
          {hosts.isLoading ? (
            <p className="hm-muted text-sm">Loading hosts</p>
          ) : hosts.isError ? (
            <p role="alert">We couldn’t load the hosts. <button className="hm-btn" onClick={() => void hosts.refetch()}>Retry</button></p>
          ) : (
            <HostsTable
              hosts={hosts.data ?? []}
              catalog={entries}
              selectedHostId={selectedHostId}
              selectedCatalogId={selectedCatalogId}
              onSelectHost={setSelectedHostId}
              onSelectCatalog={setSelectedCatalogId}
            />
          )}
        </section>
      ) : null}
    </div>
  );
}
