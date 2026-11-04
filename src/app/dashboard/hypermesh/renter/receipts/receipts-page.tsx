"use client";

import { ReceiptCard } from "@/app/dashboard/hypermesh/components/renter-panels";
import { useHypermeshLeases } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function RenterReceiptsPage() {
  const { data: controls } = usePortalControls();
  const leases = useHypermeshLeases(Boolean(controls?.can_see_leases));
  const rows = (leases.data ?? []).filter(
    (lease) => lease.status !== "offered" && lease.gross_cents != null
  );
  return (
    <div className="space-y-6">
      <header>
        <h1>Receipts</h1>
        <p className="hm-muted mt-1 text-sm">
          Paid Hypermesh leases. Customer price only.
        </p>
      </header>
      {leases.isLoading ? (
        <p className="hm-muted text-sm">Loading receipts</p>
      ) : leases.isError ? (
        <p role="alert">We couldn’t load your receipts. <button onClick={() => void leases.refetch()}>Retry receipts</button></p>
      ) : rows.length === 0 ? (
        <p className="hm-muted text-sm">No receipts yet.</p>
      ) : (
        <div className="space-y-4">
          {rows.map((lease) => (
            <ReceiptCard key={lease.id} lease={lease} />
          ))}
        </div>
      )}
    </div>
  );
}
