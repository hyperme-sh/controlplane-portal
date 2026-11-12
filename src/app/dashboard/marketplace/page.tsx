export const metadata = { title: "Marketplace" };

import { Suspense } from "react";

import { MarketplacePage } from "@/app/dashboard/marketplace/marketplace-page";

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-muted-foreground">Loading…</div>
      }
    >
      <MarketplacePage />
    </Suspense>
  );
}
