"use client";

import { useState } from "react";
import Link from "next/link";

import { mergeCertifiedHosts } from "@/app/dashboard/hypermesh/certified-map";
import { HostsTable } from "@/app/dashboard/hypermesh/components/renter-panels";
import { ProtectionOptions } from "@/app/dashboard/hypermesh/components/protection-options";
import { canStartRenterCheckout } from "@/app/dashboard/hypermesh/role";
import {
  useHypermeshCatalog,
  useHypermeshRenterCatalog,
  useHypermeshRenterHosts,
  type ProtectionMode,
} from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function RenterHostsPage() {
  const { data: controls } = usePortalControls();
  const canBrowse = canStartRenterCheckout(controls);
  const [protection, setProtection] = useState<ProtectionMode[]>([]);
  const hosts = useHypermeshRenterHosts(null, canBrowse, protection);
  const catalog = useHypermeshCatalog();
  const renterCatalog = useHypermeshRenterCatalog();
  const entries = mergeCertifiedHosts(catalog.data ?? [], renterCatalog.data ?? []);
  const [selectedHostId, setSelectedHostId] = useState<string | null>(null);
  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <header>
        <h1>Hosts</h1>
        <p className="hm-muted mt-1 text-sm">
          Boxes a renter may choose. Public label only. Reserve from the
          catalog or Your Model.
        </p>
      </header>
      {canBrowse && <ProtectionOptions value={protection} onChange={(value) => {
        setProtection(value);
        setSelectedHostId(null);
      }} />}
      <section className="hm-panel">
        {!canBrowse ? (
          <p className="hm-muted text-sm">
            Host list needs a renter grant.{" "}
            <Link href="/dashboard/hypermesh/enroll">Get started</Link>
          </p>
        ) : hosts.isLoading ? (
          <p className="hm-muted text-sm">Loading hosts</p>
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
      {canBrowse && entries.length > 0 ? (
        <section className="hm-panel" aria-labelledby="hm-host-models">
          <h2 id="hm-host-models">Models</h2>
          <ul className="hm-strip">
            {entries.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  aria-pressed={selectedCatalogId === entry.id}
                  onClick={() => setSelectedCatalogId(entry.id)}
                >
                  {entry.artifact_name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="text-sm">
        <Link href="/dashboard/hypermesh/renter/catalog">Full Model catalog</Link>
        {" · "}
        <Link href="/dashboard/hypermesh/renter/hardware">Your Model</Link>
      </p>
    </div>
  );
}
