"use client";

import Link from "next/link";

import {
  certifiedLabel,
  CopyId,
  sellLabel,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import { PriceLabel } from "@/app/dashboard/hypermesh/components/price-label";
import { catalogHourCents, catalogPriceId } from "@/app/dashboard/hypermesh/money";
import {
  SETTLEMENT_COPY,
  payoutAllocation,
  payoutForLease,
} from "@/app/dashboard/hypermesh/settlement";
import {
  EMPTY_RENTER_HOSTS_COPY,
  useHypermeshPayouts,
  type CatalogEntry,
  type HypermeshLease,
  type PayoutDue,
  type RenterHost,
} from "@/hooks/use-hypermesh";
import { useBillingRecord } from "@/hooks/use-payments";

const RENTER_FAIL = new Set(["failed", "refunded"]);
const ACTIVE = new Set(["active", "starting", "paid"]);

export const UNCERTIFIED_LEASE_COPY = "Not certified yet — unavailable for lease.";

export function HostChooser({
  hosts,
  selectedId,
  onSelect,
}: {
  hosts: RenterHost[];
  selectedId: string | null;
  onSelect: (deviceId: string) => void;
}) {
  if (hosts.length === 0) {
    return <p className="hm-muted text-sm">{EMPTY_RENTER_HOSTS_COPY}</p>;
  }
  return (
    <fieldset className="hm-host-chooser">
      <legend>Hosts</legend>
      <table>
        <thead>
          <tr>
            <th>Host</th>
            <th>Class</th>
            <th>Certified</th>
            <th>Online</th>
            <th>Sell</th>
          </tr>
        </thead>
        <tbody>
          {hosts.map((host) => {
            const mark = host.certified ? "certified" : "not";
            const sell = sellLabel(host.sell_state);
            return (
              <tr key={host.device_id}>
                <td>
                  <input
                    type="radio"
                    name="hm-renter-host"
                    value={host.device_id}
                    checked={selectedId === host.device_id}
                    aria-label={host.public_label}
                    onChange={() => onSelect(host.device_id)}
                  />{" "}
                  <span>{host.public_label}</span>
                </td>
                <td>{host.class_id}</td>
                <td className={host.certified ? "hm-pass" : "hm-hold"}>{mark}</td>
                <td>{host.online ? "online" : "offline"}</td>
                <td>
                  <span className={sell === "selling" ? "hm-chip hm-pass" : "hm-chip hm-hold"}>
                    {sell}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </fieldset>
  );
}

export function CatalogStrip({ entries }: { entries: CatalogEntry[] }) {
  if (entries.length === 0) {
    return <p className="hm-muted text-sm">No public catalog rows.</p>;
  }
  return (
    <ul className="hm-strip">
      {entries.map((entry) => {
        const mark = entry.certified ? certifiedLabel("green") : "not";
        return (
          <li key={entry.id}>
            <Link href={`/dashboard/hypermesh/renter/catalog#${entry.id}`}>
              {entry.artifact_name}
            </Link>
            <span className={entry.certified ? "hm-pass" : "hm-hold"}>{mark}</span>
            <PriceLabel cents={catalogHourCents(entry)} unit="hour" />
          </li>
        );
      })}
    </ul>
  );
}

export function ModelCards({ entries }: { entries: CatalogEntry[] }) {
  const { reader } = useBrand();
  const human = reader === "human";
  if (entries.length === 0) {
    return <p className="hm-muted text-sm">No public catalog rows.</p>;
  }
  return (
    <div className="hm-grid hm-grid-2">
      {entries.map((entry) => {
        const mark = entry.certified ? certifiedLabel("green") : "not";
        return (
          <article key={entry.id} id={entry.id} className="hm-panel">
            <h3>{entry.artifact_name}</h3>
            <p className="hm-muted text-sm">
              {human ? "Certified" : "certified"}:{" "}
              <span className={entry.certified ? "hm-pass" : "hm-hold"}>{mark}</span>
            </p>
            <p>
              <PriceLabel cents={catalogHourCents(entry)} unit="hour" />
              <span className="hm-muted"> · </span>
              <PriceLabel cents={entry.per_1k_token_cents} unit="1k" />
            </p>
            {entry.certified ? (
              <p className="mt-3">
                <Link href={checkoutHref(entry)} className="hm-btn-link">
                  Checkout
                </Link>
              </p>
            ) : (
              <p className="hm-muted mt-3 text-sm">{UNCERTIFIED_LEASE_COPY}</p>
            )}
          </article>
        );
      })}
    </div>
  );
}

export function checkoutHref(entry: CatalogEntry): string {
  const priceId = catalogPriceId(entry);
  const base = `/dashboard/hypermesh/renter/checkout/${encodeURIComponent(entry.id)}`;
  return priceId ? `${base}?price_id=${encodeURIComponent(priceId)}` : base;
}

export function ActiveLeasesTable({ leases }: { leases: HypermeshLease[] }) {
  const rows = leases.filter((lease) => ACTIVE.has(lease.status));
  if (rows.length === 0) {
    return (
      <p className="hm-muted text-sm">
        No active leases.{" "}
        <Link href="/dashboard/hypermesh/renter/catalog">Start from the catalog.</Link>
      </p>
    );
  }
  return (
    <table>
      <thead>
        <tr>
          <th>Lease</th>
          <th>Catalog</th>
          <th>Status</th>
          <th>Customer price</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((lease) => (
          <tr key={lease.id}>
            <td>
              <Link href={`/dashboard/hypermesh/renter/leases/${lease.id}`}>
                Open
              </Link>
            </td>
            <td className="hm-mono">{lease.catalog_id ?? lease.class_id}</td>
            <td>{lease.status}</td>
            <td>
              <PriceLabel cents={lease.gross_cents} unit="total" />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function SpendSummary({ leases }: { leases: HypermeshLease[] }) {
  const spent = leases.reduce((sum, lease) => {
    if (lease.status === "offered" || lease.gross_cents == null) return sum;
    return sum + lease.gross_cents;
  }, 0);
  const hasAny = leases.some((lease) => lease.gross_cents != null);
  return (
    <p>
      Customer spend:{" "}
      <PriceLabel cents={hasAny ? spent : null} unit="total" empty="No spend yet" />
    </p>
  );
}

export function KeysPreview({
  keys,
}: {
  keys: { id: string; name?: string | null; key_prefix: string; purpose?: string | null }[];
}) {
  const shown = keys.slice(0, 3);
  return (
    <div>
      {shown.length === 0 ? (
        <p className="hm-muted text-sm">No keys yet.</p>
      ) : (
        <ul className="hm-plain">
          {shown.map((key) => (
            <li key={key.id}>
              <span className="hm-mono">{key.key_prefix}</span>{" "}
              <span className="hm-muted">{key.purpose ?? "renter"}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2">
        <Link href="/dashboard/hypermesh/renter/keys">Manage keys</Link>
      </p>
    </div>
  );
}

export function RecentErrors({ leases }: { leases: HypermeshLease[] }) {
  const rows = leases.filter((lease) => RENTER_FAIL.has(lease.status));
  if (rows.length === 0) {
    return <p className="hm-muted text-sm">No recent errors.</p>;
  }
  return (
    <ul className="hm-plain">
      {rows.map((lease) => (
        <li key={lease.id}>
          Checkout or lease did not complete ({lease.status}).{" "}
          <Link href={`/dashboard/hypermesh/renter/leases/${lease.id}`}>Open lease</Link>
        </li>
      ))}
    </ul>
  );
}

export function ReceiptCard({
  lease,
  payout,
  billing,
}: {
  lease: HypermeshLease | null | undefined;
  payout?: PayoutDue | null;
  billing?: {
    id: string;
    status: string;
    amount?: number | null;
    currency: string;
    payment_type: string;
    stripe_session_id?: string | null;
  } | null;
}) {
  if (!lease) {
    return (
      <p className="hm-muted text-sm">
        No receipt yet. If you just paid, wait a moment or open leases.
      </p>
    );
  }
  const allocation = payoutAllocation(payout);
  return (
    <div className="hm-panel">
      <h2>Receipt</h2>
      <p>
        Lease <CopyId value={lease.id} label="lease id" />
      </p>
      <p>Status: {lease.status}</p>
      <p>
        Customer price: <PriceLabel cents={lease.gross_cents} unit="total" />
      </p>
      <p className="hm-mono text-sm">{lease.catalog_id ?? lease.class_id}</p>
      {lease.billing_record_id && (
        <p>
          Billing record <CopyId value={lease.billing_record_id} label="billing record id" />
        </p>
      )}
      {lease.stripe_session_id && (
        <p className="hm-mono text-sm">Stripe session: {lease.stripe_session_id}</p>
      )}
      {billing && (
        <p className="hm-muted text-sm">
          Payment-service {billing.payment_type} {billing.status}
          {billing.amount != null ? ` ${billing.amount} ${billing.currency}` : ""}.
        </p>
      )}
      <p className="hm-muted mt-2 text-sm">{SETTLEMENT_COPY}</p>
      {allocation && allocation.net_cents != null && (
        <p>
          Host net: <PriceLabel cents={allocation.net_cents} unit="total" />
          {allocation.status ? ` (${allocation.status})` : ""}
        </p>
      )}
      {lease.status === "active" ||
      lease.status === "paid" ||
      lease.status === "starting" ? (
        <p className="mt-3">
          <Link href={`/dashboard/hypermesh/renter/leases/${lease.id}`}>
            Open active lease
          </Link>
        </p>
      ) : (
        <p className="mt-3">
          <Link href={`/dashboard/hypermesh/renter/leases/${lease.id}`}>Open lease</Link>
        </p>
      )}
    </div>
  );
}

export function BoundReceiptCard({
  lease,
}: {
  lease: HypermeshLease | null | undefined;
}) {
  const payouts = useHypermeshPayouts(Boolean(lease));
  const billing = useBillingRecord(lease?.billing_record_id ?? null);
  return (
    <ReceiptCard
      lease={lease}
      payout={payoutForLease(payouts.data?.items, lease?.id)}
      billing={billing.data}
    />
  );
}

export function CheckoutSummary({
  entry,
  canceled,
  failed,
}: {
  entry: CatalogEntry | undefined;
  canceled?: boolean;
  failed?: boolean;
}) {
  return (
    <div className="hm-panel">
      <h2>Checkout</h2>
      {canceled && (
        <p className="hm-hold">Checkout canceled. No charge.</p>
      )}
      {failed && (
        <p className="hm-fail">
          Checkout did not complete. Try again or pick another model.
        </p>
      )}
      {entry ? (
        <>
          <p>{entry.artifact_name}</p>
          <p>
            Certified:{" "}
            <span className={entry.certified ? "hm-pass" : "hm-hold"}>
              {entry.certified ? certifiedLabel("green") : "not"}
            </span>
          </p>
          <p>
            <PriceLabel cents={catalogHourCents(entry)} unit="hour" />
            <span className="hm-muted"> · </span>
            <PriceLabel cents={entry.per_1k_token_cents} unit="1k" />
          </p>
          <p className="hm-muted mt-2 text-sm">
            Fyber is merchant of record. Card charge opens Stripe Checkout.
          </p>
        </>
      ) : (
        <p className="hm-muted text-sm">Catalog entry is not on this plane.</p>
      )}
    </div>
  );
}

export function LeasesTable({ leases }: { leases: HypermeshLease[] }) {
  if (leases.length === 0) {
    return (
      <p className="hm-muted text-sm">
        No leases.{" "}
        <Link href="/dashboard/hypermesh/renter/catalog">Start from the catalog.</Link>
      </p>
    );
  }
  return (
    <table>
      <thead>
        <tr>
          <th>Lease</th>
          <th>Status</th>
          <th>Catalog</th>
          <th>Customer price</th>
        </tr>
      </thead>
      <tbody>
        {leases.map((lease) => (
          <tr key={lease.id}>
            <td>
              <Link href={`/dashboard/hypermesh/renter/leases/${lease.id}`}>Open</Link>
            </td>
            <td>{lease.status}</td>
            <td className="hm-mono">{lease.catalog_id ?? "—"}</td>
            <td>
              <PriceLabel cents={lease.gross_cents} unit="total" />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
