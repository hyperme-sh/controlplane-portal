"use client";
import { useState } from "react";
import { useLeaseCheckout } from "@/hooks/use-lease-checkout";
import { checkoutStorageKey, openLeaseCheckout, paymentLabel } from "@/lib/lease-checkout";

export function LeasePaymentPanel({leaseId}: {leaseId: string}) {
  const {scope, enabled, status, pay} = useLeaseCheckout(leaseId);
  const [error, setError] = useState<string | null>(null);
  if (!enabled) return <p>Hosted checkout is unavailable for this organization.</p>;
  if (status.isError) return <p role="alert">Payment status could not be loaded. <button onClick={() => void status.refetch()}>Retry payment status</button></p>;
  const row = status.data;
  if (!row) return <p role="status">Loading payment status…</p>;
  const label = paymentLabel(row);
  const canPay = label === "Pending" && row.status === "offered" && row.payment_status === "pending" && row.payment_currency === "usd";
  return <section aria-label="Lease payment" className="hm-panel space-y-3">
    <h2>Lease payment</h2><p role="status">{label}</p>
    {row.payment_currency === "usd" && Number.isSafeInteger(row.gross_cents) && row.gross_cents! >= 0 && <p>USD {(row.gross_cents! / 100).toFixed(2)}</p>}
    {label === "Pending" && <p>Waiting for the payment owner to confirm payment. Returning from checkout does not confirm payment.</p>}
    {label === "Refunded" && <p>The payment owner reports this lease as refunded.</p>}
    {label === "Failed" && <p>The lease did not complete. Refund status is reported by the payment owner.</p>}
    {canPay && <button className="hm-btn" disabled={pay.isPending} onClick={async () => {
      setError(null);
      try {
        const fresh = await pay.mutateAsync();
        openLeaseCheckout(fresh, checkoutStorageKey(scope.tenantId!, scope.organizationId!, scope.subject!), sessionStorage, url => window.location.assign(url));
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Checkout is unavailable."); }
    }}>Pay</button>}
    <button onClick={() => void status.refetch()}>Refresh payment status</button>
    {error && <p role="alert">{error}</p>}
  </section>;
}
