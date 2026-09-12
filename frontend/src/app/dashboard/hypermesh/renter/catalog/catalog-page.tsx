"use client";

import { ModelCards } from "@/app/dashboard/hypermesh/components/renter-panels";
import { useHypermeshCatalog } from "@/hooks/use-hypermesh";

export function RenterCatalogPage() {
  const catalog = useHypermeshCatalog();
  return (
    <div className="space-y-6">
      <header>
        <h1>Catalog</h1>
        <p className="hm-muted mt-1 text-sm">
          Full Model cards. Price comes from the catalog API. Checkout starts a
          Hypermesh lease.
        </p>
      </header>
      {catalog.isLoading ? (
        <p className="hm-muted text-sm">Loading catalog</p>
      ) : (
        <ModelCards entries={catalog.data ?? []} />
      )}
    </div>
  );
}
