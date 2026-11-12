"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ReceiptCard } from "@/app/dashboard/hypermesh/components/renter-panels";
import { RentalHistory, useRentalHistory } from "@/app/dashboard/hypermesh/components/rental-history";

export function RenterReceiptsPage() {
  const history = useRentalHistory();
  const selectedId = useSearchParams().get("lease");
  const rows = history.rows.filter(row => row.status !== "offered" && row.gross_cents != null);
  const selected = rows.find(row => row.id === selectedId);
  return <div className="space-y-6">
    <header><h1>Payment history</h1><p>Paid Hypermesh rentals. Customer price only.</p></header>
    {history.unavailable ?? (selectedId ? <>
      <Link href="/dashboard/hypermesh/renter/receipts">All payments</Link>
      {selected ? <ReceiptCard key={selected.id} lease={selected} /> : <p>Payment unavailable.</p>}
    </> : <RentalHistory rows={rows} payment />)}
  </div>;
}
