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
  EMPTY_RENTER_HOSTS_COPY,
  type CatalogEntry,
  type HypermeshLease,
  type RenterHost,
} from "@/hooks/use-hypermesh";
import { useBillingRecord } from "@/hooks/use-payments";

const RENTER_FAIL = new Set(["failed", "refunded"]);
const ACTIVE = new Set(["active", "starting", "paid"]);

export const UNCERTIFIED_LEASE_COPY = "Not certified yet — unavailable for lease.";

export const PAY_MOTION_COPY =
  "One motion: Stripe cash in, lease out. Stripe does not settle the lease. The contract unit is USDC.";

export function HostsTable({ hosts }: { hosts: RenterHost[] }) {
  if (hosts.length === 0) {
    return <p className="hm-muted text-sm">{EMPTY_RENTER_HOSTS_COPY}</p>;
  }
  return (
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
              <td>{host.public_label}</td>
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
  );
}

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

export function LeaseBillingFields({ lease }: { lease: HypermeshLease }) {
  return (
    <>
      <p>
        Billing record{" "}
        {lease.billing_record_id ? (
          <CopyId value={lease.billing_record_id} label="billing record id" />
        ) : (
          "—"
        )}
      </p>
      <p>
        Stripe session{" "}
        {lease.stripe_session_id ? (
          <span className="hm-mono text-sm">{lease.stripe_session_id}</span>
        ) : (
          "—"
        )}
      </p>
    </>
  );
}

function usdcFieldsFromBillingRecord(record: unknown): {
  net_usdc_atoms?: number;
  host_pubkey?: string;
} {
  if (!record || typeof record !== "object") return {};
  const row = record as Record<string, unknown>;
  const conversion = row.usdc_conversion;
  const atoms = row.net_usdc_atoms;
  const pubkey = row.host_pubkey;
  const atomsOnRead =
    typeof atoms === "number" && Number.isFinite(atoms);
  const pubkeyOnRead = typeof pubkey === "string" && Boolean(pubkey.trim());
  const unitMap = conversion === "unit_map";
  // Atoms and host pubkey are not conversion and not host-paid. Show them
  // only when this billing-record JSON already returns the field and
  // usdc_conversion === "unit_map". Missing or any other value hides both.
  return {
    ...(unitMap && atomsOnRead ? { net_usdc_atoms: atoms } : {}),
    ...(unitMap && pubkeyOnRead ? { host_pubkey: pubkey } : {}),
  };
}

export function ReceiptCard({
  lease,
}: {
  lease: HypermeshLease | null | undefined;
}) {
  const billing = useBillingRecord(lease?.billing_record_id ?? null);
  const usdc = usdcFieldsFromBillingRecord(billing.data);
  if (!lease) {
    return (
      <p className="hm-muted text-sm">
        No receipt yet. If you just paid, wait a moment or open leases.
      </p>
    );
  }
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
      <LeaseBillingFields lease={lease} />
      {usdc.net_usdc_atoms != null ? (
        <p>
          unit_map{" "}
          <span className="hm-mono">{usdc.net_usdc_atoms}</span>
        </p>
      ) : null}
      {usdc.host_pubkey ? (
        <p>
          Host pubkey <span className="hm-mono">{usdc.host_pubkey}</span>
        </p>
      ) : null}
      {lease.status === "active" || lease.status === "paid" || lease.status === "starting" ? (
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
          <p className="hm-muted mt-2 text-sm">{PAY_MOTION_COPY}</p>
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
          <th>Billing record</th>
          <th>Stripe session</th>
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
            <td>
              {lease.billing_record_id ? (
                <CopyId value={lease.billing_record_id} label="billing record id" />
              ) : (
                "—"
              )}
            </td>
            <td className="hm-mono">{lease.stripe_session_id ?? "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
