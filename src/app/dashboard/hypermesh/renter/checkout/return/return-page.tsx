"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAccountingCapabilities } from "@/hooks/use-accounting";
import { useHypermeshLeases } from "@/hooks/use-hypermesh";
import { checkoutStorageKey } from "@/lib/lease-checkout";
import { LeasePaymentPanel } from "../lease-payment";

export function CheckoutReturnPage() {
  const caps = useAccountingCapabilities();
  const {scope} = caps;
  const key = scope.enabled ? checkoutStorageKey(scope.tenantId!, scope.organizationId!, scope.subject!) : null;
  const [stored, setStored] = useState<{key: string | null; id: string | null} | null>(null);
  useEffect(() => {
    let id: string | null = null;
    try { id = key ? sessionStorage.getItem(key) : null; } catch { /* Offer the owner lease list. */ }
    if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) id = null;
    setStored({key, id});
  }, [key]);
  const ready = stored?.key === key;
  const id = ready ? stored?.id : null;
  const leases = useHypermeshLeases(Boolean(key && ready && !id));
  return <div className="space-y-6"><h1>Lease payment status</h1>
    {!key ? <p>Select an authorized organization to view payment status.</p> : !ready ? <p>Loading checkout…</p> : id ? <LeasePaymentPanel key={key + id} leaseId={id} /> : <section>
      <p>No checkout is stored in this tab. Select a pending lease.</p>
      {leases.isError ? <p role="alert">Leases could not be loaded. <button onClick={() => void leases.refetch()}>Retry leases</button></p> : leases.isLoading ? <p>Loading leases…</p> : <ul>{(leases.data ?? []).filter(row => row.status === "offered").map(row => <li key={row.id}><Link href={`/dashboard/hypermesh/renter/leases/${encodeURIComponent(row.id)}`}>Lease {row.id}</Link></li>)}</ul>}
    </section>}
  </div>;
}
