"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { ReceiptCard } from "@/app/dashboard/hypermesh/components/renter-panels";
import { useHypermeshLeases } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function RenterCheckoutReturnPage() {
  const params = useSearchParams();
  const sessionId = params.get("session_id");
  const leaseId = params.get("lease_id");
  const { data: controls } = usePortalControls();
  const leases = useHypermeshLeases(Boolean(controls?.can_see_leases) || true);
  const lease = useMemo(() => {
    const rows = leases.data ?? [];
    if (leaseId) return rows.find((row) => row.id === leaseId);
    if (sessionId) return rows.find((row) => row.stripe_session_id === sessionId);
    return (
      rows.find((row) => row.status === "active") ??
      rows.find((row) => row.status === "paid") ??
      rows.find((row) => row.status === "starting") ??
      rows[0]
    );
  }, [leaseId, leases.data, sessionId]);

  return (
    <div className="space-y-6">
      <header>
        <h1>Receipt</h1>
        <p className="hm-muted mt-1 text-sm">
          Hypermesh lease after Stripe cash-in. Stripe does not settle the lease.
        </p>
      </header>
      {leases.isLoading ? (
        <p className="hm-muted text-sm">Loading receipt</p>
      ) : (
        <ReceiptCard lease={lease} />
      )}
    </div>
  );
}
