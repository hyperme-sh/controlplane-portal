"use client";

import { LeasesTable } from "@/app/dashboard/hypermesh/components/renter-panels";
import { useHypermeshLeases } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function RenterLeasesPage() {
  const { data: controls } = usePortalControls();
  const leases = useHypermeshLeases(Boolean(controls?.can_see_leases));
  return (
    <div className="space-y-6">
      <header>
        <h1>Leases</h1>
      </header>
      <section className="hm-panel">
        {leases.isLoading ? (
          <p className="hm-muted text-sm">Loading leases</p>
        ) : (
          <LeasesTable leases={leases.data ?? []} />
        )}
      </section>
    </div>
  );
}
