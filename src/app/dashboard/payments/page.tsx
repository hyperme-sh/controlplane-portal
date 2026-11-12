export const metadata = { title: "Payments and budgets" };

import { Suspense } from "react";

import { PaymentsPage } from "@/app/dashboard/payments/payments-page";

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-muted-foreground">Loading…</div>
      }
    >
      <PaymentsPage />
    </Suspense>
  );
}
