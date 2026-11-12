"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useTenantSession } from "@/components/tenant-session-context";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { useBillingRecord, useBillingRecords } from "@/hooks/use-payments";
import { usePurchaseListing } from "@/hooks/use-marketplace";
import { portalFetchStatus } from "@/lib/portal-fetch";
import { PriceLabel } from "@/app/dashboard/hypermesh/components/price-label";
import type { components } from "@/lib/schema/spanopticon-api";

type Payment = components["schemas"]["payment__BillingRecordReadResponse"];

function PaymentAmount({ row }: { row: Payment }) {
  return row.currency.toLowerCase() === "usd" ? <PriceLabel cents={row.amount} unit="total" /> : <span>{row.amount ?? "Unknown"} {row.currency.toUpperCase()} minor units</span>;
}
function paymentDate(value?: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString().replace("T", " ").replace(".000Z", " UTC") : "Date unavailable";
}

export function PaymentsPage() {
  const session = useTenantSession();
  const enabled = useEdgeQueryEnabled();
  const id = useSearchParams().get("payment");
  if (session.switching) return <p role="status">Loading payment access…</p>;
  if (session.switchError) return <p role="alert">Payment access is unavailable. <button onClick={session.refresh}>Retry access</button></p>;
  if (!enabled) return <p>Select an authorized scope to view payments. <Link href="/dashboard">Return to overview</Link></p>;
  return <div className="space-y-6"><h1 className="text-xl font-semibold">Payments</h1>
    <Link href="/dashboard/marketplace">Browse marketplace</Link>
    {id ? <PaymentDetail key={id} id={id} /> : <PaymentHistory />}
  </div>;
}

function PaymentHistory() {
  const [page, setPage] = useState(0);
  const records = useBillingRecords(20, page * 20);
  if (records.isError) return <p role="alert">Payment history could not be loaded. <button onClick={() => void records.refetch()}>Retry payments</button></p>;
  if (!records.data) return <p role="status">Loading payments…</p>;
  const items = records.data.items;
  return <section aria-label="Your payments" className="space-y-4">
    {!items.length ? <p>No payments on this page.</p> : <ul className="space-y-3">
      {items.map(row => <li key={row.id} className="rounded border p-4 break-words">
        <Link className="break-all" href={`/dashboard/payments?payment=${encodeURIComponent(row.id)}`}>Payment {row.id}</Link>
        <p>{paymentDate(row.created_at)}</p><p>Status: {row.status}</p><p>Amount: <PaymentAmount row={row} /></p>
      </li>)}
    </ul>}
    <nav aria-label="Payment pages" className="flex flex-wrap gap-4">
      <button disabled={!page} onClick={() => setPage(page - 1)}>Previous page</button>
      <span>Page {page + 1}</span>
      <button disabled={(page + 1) * 20 >= records.data.total} onClick={() => setPage(page + 1)}>Next page</button>
    </nav>
  </section>;
}

function PaymentDetail({ id }: { id: string }) {
  const payment = useBillingRecord(id, true);
  const purchase = usePurchaseListing();
  const row = payment.data;
  const listingId = typeof row?.extra_metadata?.listing_id === "string" ? row.extra_metadata.listing_id : null;
  const rawTax = row?.extra_metadata?.tax_receipt;
  const tax = rawTax && typeof rawTax === "object" ? rawTax as Record<string, unknown> : null;
  const validTax = tax && [tax.subtotal_cents, tax.tax_cents, tax.total_cents].every(v => typeof v === "number" && Number.isSafeInteger(v) && v >= 0) && (tax.subtotal_cents as number) + (tax.tax_cents as number) === tax.total_cents;
  return <section className="space-y-4">
    <Link href="/dashboard/payments">All payments</Link>
    {payment.isError ? <p role="alert">{[403,404].includes(portalFetchStatus(payment.error) ?? 0) ? "Payment unavailable." : <>Payment could not be loaded. <button onClick={() => void payment.refetch()}>Retry payment</button></>}</p> : !row ? <p role="status">Loading payment…</p> : <>
      <h2>Payment summary</h2><p className="break-all">Payment {row.id}</p>
      <p>{paymentDate(row.created_at)}</p><p>Status: {row.status}</p><p>Amount: <PaymentAmount row={row} /></p>
      {row.status === "pending" && <p>Payment is incomplete. Your purchase becomes available after payment succeeds.</p>}
      {validTax && row.currency.toLowerCase() === "usd" && <div><p>Original subtotal: <PriceLabel cents={tax.subtotal_cents as number} unit="total" /></p><p>Original tax: <PriceLabel cents={tax.tax_cents as number} unit="total" /></p><p>Original paid total: <PriceLabel cents={tax.total_cents as number} unit="total" /></p></div>}
      {listingId && row.status === "succeeded" && <button disabled={purchase.isPending || purchase.isSuccess} onClick={() => purchase.mutate({ listingId, billingRecordId: row.id })}>Complete purchase</button>}
      {purchase.isError && <p role="alert">The purchase could not be completed. Try again.</p>}
      {purchase.isSuccess && <p role="status">Purchase complete.</p>}
      {purchase.data?.license_key && <p className="break-all">License key: {purchase.data.license_key}</p>}
    </>}
  </section>;
}
