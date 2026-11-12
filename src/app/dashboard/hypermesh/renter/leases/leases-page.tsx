"use client";

import { RentalHistory, useRentalHistory } from "@/app/dashboard/hypermesh/components/rental-history";

export function RenterLeasesPage() {
  const history = useRentalHistory();
  return <div className="space-y-6">
    <header><h1>Leases</h1></header>
    {history.unavailable ?? <RentalHistory rows={history.rows} />}
  </div>;
}
