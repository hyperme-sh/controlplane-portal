"use client";

import Link from "next/link";
import { LeasePaymentPanel } from "../checkout/lease-payment";
import { portalFetchStatus } from "@/lib/portal-fetch";

import { CopyId } from "@/app/dashboard/hypermesh/brand-axes";
import { PriceLabel } from "@/app/dashboard/hypermesh/components/price-label";
import {
  LeaseBillingFields,
  PAY_MOTION_COPY,
} from "@/app/dashboard/hypermesh/components/renter-panels";
import { downloadJson } from "@/app/dashboard/aiuditor/export-json";
import {
  useCompleteLease,
  useHypermeshLease,
  useHypermeshLeaseAudit,
  useRenewLease,
} from "@/hooks/use-hypermesh";

export function RenterLeaseDetailPage({ leaseId }: { leaseId: string }) {
  const lease = useHypermeshLease(leaseId);
  const audit = useHypermeshLeaseAudit(leaseId, Boolean(lease.data) && !lease.isError);
  const renew = useRenewLease();
  const complete = useCompleteLease();
  const row = lease.data;
  const active = row?.status === "active";
  // A paid lease keeps the hours its payment priced; the API refuses renew.
  const paid =
    row != null && (row.billing_record_id != null || (row.gross_cents ?? 0) > 0);
  const events = audit.data ?? [];
  return (
    <div className="space-y-6">
      <header>
        <h1>Lease</h1>
        <p className="mt-1">
          <Link href="/dashboard/hypermesh/renter/leases">All leases</Link>
        </p>
      </header>
      <section className="hm-panel">
        {lease.isLoading ? (
          <p className="hm-muted text-sm">Loading lease</p>
        ) : lease.isError ? (
          <p role="alert">{[403, 404].includes(portalFetchStatus(lease.error) ?? 0) ? "Rental unavailable." : <>Rental could not be loaded. <button onClick={() => void lease.refetch()}>Retry rental</button></>}</p>
        ) : !row ? (
          <p className="hm-muted text-sm">Rental unavailable.</p>
        ) : (
          <>
            <p>
              <CopyId value={row.id} label="lease id" />
            </p>
            <p>Status: {row.status}</p>
            {row.payment_currency === "usd" && <LeasePaymentPanel leaseId={row.id} />}
            {row.status !== "offered" && row.gross_cents != null && <Link href={`/dashboard/hypermesh/renter/receipts?lease=${encodeURIComponent(row.id)}`}>View payment</Link>}
            {active && row.catalog_id && <Link href={`/dashboard/hypermesh/renter/access?lease=${encodeURIComponent(row.id)}`}>Use this rental</Link>}
            <p className="hm-mono text-sm">{row.catalog_id ?? row.class_id}</p>
            <p>
              Customer price: <PriceLabel cents={row.gross_cents} unit="total" />
            </p>
            <p className="hm-mono text-sm">
              Token count: {row.usage?.token_count ?? 0}
            </p>
            <LeaseBillingFields lease={row} />
            {active && (
              <div className="mt-3 flex flex-wrap gap-3">
                {!paid && (
                  <button
                    type="button"
                    className="hm-btn"
                    disabled={renew.isPending}
                    onClick={() => renew.mutate({ leaseId: row.id })}
                  >
                    Renew
                  </button>
                )}
                <button
                  type="button"
                  className="hm-btn"
                  disabled={complete.isPending}
                  onClick={() => complete.mutate(row.id)}
                >
                  Complete
                </button>
              </div>
            )}
            {active && paid && (
              <p className="hm-muted mt-2 text-sm">
                This lease is paid for its reserved hours. To add hours, open a new lease.
              </p>
            )}
            {renew.isError && (
              <p className="hm-fail mt-2 text-sm">{renew.error.message}</p>
            )}
            {complete.isError && (
              <p className="hm-fail mt-2 text-sm">{complete.error.message}</p>
            )}
            <p className="hm-muted mt-3 text-sm">{PAY_MOTION_COPY}</p>
          </>
        )}
      </section>
      {row && !lease.isError && <section className="hm-panel" aria-labelledby="hm-aiuditor-lease-audit">
        <h2 id="hm-aiuditor-lease-audit">AIuditor lease audit</h2>
        <p className="hm-muted mb-2 text-sm">
          Status changes only. No prompt bodies.
        </p>
        {audit.isLoading ? (
          <p className="hm-muted text-sm">Loading audit</p>
        ) : audit.isError ? (
          <p role="alert">Status history could not be loaded. <button onClick={() => void audit.refetch()}>Retry status history</button></p>
        ) : events.length === 0 ? (
          <p className="hm-muted text-sm">No audit events.</p>
        ) : (
          <>
            <div className="mb-3">
              <button
                type="button"
                className="hm-btn"
                onClick={() =>
                  downloadJson(`aiuditor-lease-${leaseId}-audit.json`, events)
                }
              >
                Export audit
              </button>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Status</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.event_id}>
                    <td className="hm-mono text-xs">{event.recorded_at}</td>
                    <td>{event.status}</td>
                    <td>{event.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>}
    </div>
  );
}
