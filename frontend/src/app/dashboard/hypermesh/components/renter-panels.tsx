"use client";

import Link from "next/link";
import { useReceiptProvenance } from "@/hooks/use-hypermesh";
import { CatalogCertificationBadge, HostCertificationBadge } from "./certification-badge";

import {
  CopyId,
  sellLabel,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import {
  catalogLabel,
  certifiedCatalogIds,
  certifiedHostRefs,
  isCertifiedPair,
  leasableWithoutPair,
} from "@/app/dashboard/hypermesh/certified-map";
import { PriceLabel } from "@/app/dashboard/hypermesh/components/price-label";
import {
  catalogHourCents,
  formatUsdcFromAtoms,
} from "@/app/dashboard/hypermesh/money";
import {
  EMPTY_RENTER_HOSTS_COPY,
  type CatalogEntry,
  type HypermeshLease,
  type RenterHost,
} from "@/hooks/use-hypermesh";
import {
  useBillingRecord,
  useSettleUsdcTestCredit,
  useStablecoinCheckoutEnabled,
  useOpenStablecoinCheckout,
} from "@/hooks/use-payments";

const RENTER_FAIL = new Set(["failed", "refunded"]);
const ACTIVE = new Set(["active", "starting", "paid"]);

export const UNCERTIFIED_LEASE_COPY = "Not certified yet — unavailable for lease.";

export const PAY_MOTION_COPY =
  "Pay with crypto through Stripe when available. Your lease starts after payment is confirmed.";

export const USDC_DEPOSIT_NOT_OPEN_COPY =
  "USDC deposit payment is not open on this plane yet. The lease stays offered until it is paid.";

type ChooserSelection = {
  catalog?: CatalogEntry[];
  selectedHostId?: string | null;
  selectedCatalogId?: string | null;
  onSelectHost?: (deviceId: string) => void;
  onSelectCatalog?: (catalogId: string) => void;
};

function CertifiedChip({
  label,
  highlighted,
  pressed,
  onClick,
}: {
  label: string;
  highlighted: boolean;
  pressed: boolean;
  onClick?: () => void;
}) {
  const className = highlighted ? "hm-chip hm-pass hm-match" : "hm-chip hm-pass";
  const text = `${label} Certified`;
  if (!onClick) {
    return <span className={className}>{text}</span>;
  }
  return (
    <button
      type="button"
      className={className}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {text}
    </button>
  );
}

function HostPairMarks({
  host,
  catalog,
  selectedHostId,
  selectedCatalogId,
  onSelectCatalog,
}: {
  host: RenterHost;
  catalog: CatalogEntry[];
  selectedHostId: string | null;
  selectedCatalogId: string | null;
  onSelectCatalog?: (catalogId: string) => void;
}) {
  const ids = certifiedCatalogIds(host);
  const selected = selectedHostId === host.device_id;
  const focus = catalog.find((entry) => entry.id === selectedCatalogId);
  const pending = Boolean(selected && focus && leasableWithoutPair(host, focus));
  const protection = host.qualified_protection_modes ?? [];
  if (ids.length === 0 && !pending && protection.length === 0) return null;
  return (
    <div className="hm-chips">
      {protection.includes("physical_memory") && <span className="hm-chip">Physical RAM qualified</span>}
      {protection.includes("confidential_execution") && <span className="hm-chip">Confidential execution qualified</span>}
      {ids.map((id) => (
        <CertifiedChip
          key={id}
          label={catalogLabel(catalog, id)}
          highlighted={selected || selectedCatalogId === id}
          pressed={selectedCatalogId === id}
          onClick={onSelectCatalog ? () => onSelectCatalog(id) : undefined}
        />
      ))}
      {pending ? <span className="hm-chip hm-hold">Not yet certified</span> : null}
    </div>
  );
}

function hostMatchesCatalog(host: RenterHost, catalogId: string | null): boolean {
  if (!catalogId) return false;
  return isCertifiedPair(host, catalogId);
}

export function HostsTable({
  hosts,
  catalog = [],
  selectedHostId = null,
  selectedCatalogId = null,
  onSelectHost,
  onSelectCatalog,
}: { hosts: RenterHost[] } & ChooserSelection) {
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
          const sell = sellLabel(host.sell_state);
          const matched = hostMatchesCatalog(host, selectedCatalogId);
          return (
            <tr
              key={host.device_id}
              data-certified-match={selectedCatalogId ? String(matched) : undefined}
              className={matched ? "hm-match" : undefined}
            >
              <td>
                {onSelectHost ? (
                  <button
                    type="button"
                    aria-pressed={selectedHostId === host.device_id}
                    onClick={() => onSelectHost(host.device_id)}
                  >
                    {host.public_label}
                  </button>
                ) : (
                  host.public_label
                )}
                <HostPairMarks
                  host={host}
                  catalog={catalog}
                  selectedHostId={selectedHostId}
                  selectedCatalogId={selectedCatalogId}
                  onSelectCatalog={onSelectCatalog}
                />
              </td>
              <td>{host.class_id}</td>
              <td><HostCertificationBadge host={host} /></td>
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
  catalog = [],
  selectedCatalogId = null,
  onSelectCatalog,
}: {
  hosts: RenterHost[];
  selectedId: string | null;
  onSelect: (deviceId: string) => void;
} & ChooserSelection) {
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
            const sell = sellLabel(host.sell_state);
            const matched = hostMatchesCatalog(host, selectedCatalogId);
            return (
              <tr
                key={host.device_id}
                data-certified-match={selectedCatalogId ? String(matched) : undefined}
                className={matched ? "hm-match" : undefined}
              >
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
                  <HostPairMarks
                    host={host}
                    catalog={catalog}
                    selectedHostId={selectedId}
                    selectedCatalogId={selectedCatalogId}
                    onSelectCatalog={onSelectCatalog}
                  />
                </td>
                <td>{host.class_id}</td>
                <td><HostCertificationBadge host={host} /></td>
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
        return (
          <li key={entry.id}>
            <Link href={`/dashboard/hypermesh/renter/catalog#${entry.id}`}>
              {entry.artifact_name}
            </Link>
            <CatalogCertificationBadge entry={entry} />
            <PriceLabel cents={catalogHourCents(entry)} unit="hour" />
          </li>
        );
      })}
    </ul>
  );
}

export function ModelCards({
  entries,
  hosts = [],
  selectedHostId = null,
  selectedCatalogId = null,
  onSelectHost,
  onSelectCatalog,
}: { entries: CatalogEntry[]; hosts?: RenterHost[] } & ChooserSelection) {
  const { reader } = useBrand();
  const human = reader === "human";
  if (entries.length === 0) {
    return <p className="hm-muted text-sm">No public catalog rows.</p>;
  }
  return (
    <div className="hm-grid hm-grid-2">
      {entries.map((entry) => {
        const refs = certifiedHostRefs(entry);
        const matched = selectedHostId
          ? refs.some((host) => host.device_id === selectedHostId) ||
            hosts.some(
              (host) =>
                host.device_id === selectedHostId && isCertifiedPair(host, entry.id)
            )
          : false;
        const selectedHost = hosts.find((host) => host.device_id === selectedHostId);
        const pending = Boolean(
          selectedHost &&
            selectedCatalogId === entry.id &&
            leasableWithoutPair(selectedHost, entry)
        );
        return (
          <article
            key={entry.id}
            id={entry.id}
            className={matched ? "hm-panel hm-match" : "hm-panel"}
            data-certified-match={selectedHostId ? String(matched) : undefined}
          >
            <h3>
              {onSelectCatalog ? (
                <button
                  type="button"
                  aria-pressed={selectedCatalogId === entry.id}
                  onClick={() => onSelectCatalog(entry.id)}
                >
                  {entry.artifact_name}
                </button>
              ) : (
                entry.artifact_name
              )}
            </h3>
            <p className="hm-muted text-sm">
              {human ? "Certified" : "certified"}:{" "}
              <CatalogCertificationBadge entry={entry} />
            </p>
            <p>
              <PriceLabel cents={catalogHourCents(entry)} unit="hour" />
              <span className="hm-muted"> · </span>
              <PriceLabel cents={entry.per_1k_token_cents} unit="1k" />
            </p>
            {refs.length > 0 ? (
              <div className="hm-chips">
                {refs.map((host) => (
                  <CertifiedChip
                    key={host.device_id}
                    label={host.public_label}
                    highlighted={
                      selectedHostId === host.device_id ||
                      (selectedCatalogId === entry.id && matched)
                    }
                    pressed={selectedHostId === host.device_id}
                    onClick={
                      onSelectHost ? () => onSelectHost(host.device_id) : undefined
                    }
                  />
                ))}
              </div>
            ) : null}
            {pending ? <p className="hm-chip hm-hold">Not yet certified</p> : null}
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
  return `/dashboard/hypermesh/renter/checkout/${encodeURIComponent(entry.id)}`;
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
          Payment or lease did not complete ({lease.status}).{" "}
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
        USDC amount{" "}
        <span className="hm-mono text-sm">
          {formatUsdcFromAtoms(lease.payment_amount_atoms) ?? "—"}
        </span>
      </p>
      {lease.status === "offered" ? <UsdcLeasePayment lease={lease} /> : null}
    </>
  );
}

/** Pay an offered lease in USDC. Test networks settle from a test credit. */
export function UsdcLeasePayment({
  lease,
}: {
  lease: HypermeshLease | null | undefined;
}) {
  const settle = useSettleUsdcTestCredit();
  const checkoutEnabled = useStablecoinCheckoutEnabled();
  const checkout = useOpenStablecoinCheckout();
  const billing = useBillingRecord(lease?.billing_record_id ?? null, true);
  const stripeBound = Boolean(billing.data?.stripe_session_id) ||
    billing.data?.extra_metadata?.payment_rail === "stripe_stablecoin";
  const confirmed = billing.data?.status === "succeeded";
  const terminal = ["failed", "refunded", "refund_required"].includes(
    billing.data?.status ?? "",
  );
  if (!lease?.billing_record_id || lease.status !== "offered") return null;
  const amount = formatUsdcFromAtoms(lease.payment_amount_atoms);
  if (settle.isSuccess || confirmed) {
    return (
      <div className="hm-panel" data-testid="usdc-lease-payment">
        <p>
          Paid{amount ? ` ${amount}` : ""}.{" "}
          <Link href={`/dashboard/hypermesh/renter/leases/${lease.id}`}>
            Open lease
          </Link>
        </p>
      </div>
    );
  }
  return (
    <div className="hm-panel" data-testid="usdc-lease-payment">
      <h2>Pay for your lease</h2>
      <p>Amount: {amount ?? "—"}</p>
      {terminal ? (
        <p className="hm-muted text-sm">
          Payment is {billing.data?.status?.replaceAll("_", " ")}. Open a new
          lease or contact support.
        </p>
      ) : null}
      {!terminal && checkoutEnabled.data === true ? (
        <button
          type="button"
          className="hm-btn"
          disabled={checkout.isPending || settle.isPending}
          onClick={() =>
            checkout.mutate(lease.billing_record_id as string, {
              onSuccess: ({ checkoutUrl }) =>
                window.location.assign(checkoutUrl),
            })
          }
        >
          {checkout.isPending
            ? "Opening payment…"
            : "Pay with crypto through Stripe"}
        </button>
      ) : null}
      {checkout.isError ? (
        <p role="alert" className="hm-fail text-sm">
          {checkout.error.message}
        </p>
      ) : null}
      {!terminal &&
      !billing.isLoading &&
      !billing.isError &&
      lease.payment_test_credit_available &&
      !stripeBound &&
      !checkout.isSuccess ? (
        <button
          type="button"
          className="hm-btn"
          disabled={settle.isPending || checkout.isPending}
          onClick={() => settle.mutate(lease.billing_record_id as string)}
        >
          Pay with test USDC credit
        </button>
      ) : !terminal && checkoutEnabled.data !== true ? (
        <p className="hm-muted text-sm">
          Payment checkout is not available right now.
        </p>
      ) : null}
      <button
        type="button"
        className="hm-btn"
        disabled={billing.isFetching}
        onClick={() => void billing.refetch()}
      >
        Refresh payment status
      </button>
    </div>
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
  const provenance = useReceiptProvenance(lease?.id ?? null);
  const rawTax = billing.data?.extra_metadata?.tax_receipt;
  const tax = rawTax && typeof rawTax === "object" ? rawTax as Record<string, unknown> : null;
  const hasTax = tax && typeof tax.tax_version === "string"
    && [tax.subtotal_cents, tax.tax_cents, tax.total_cents].every((value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
    && (tax.subtotal_cents as number) + (tax.tax_cents as number) === tax.total_cents;
  const bound = provenance.data?.lease_id === lease?.id && provenance.data?.billing_record_id === lease?.billing_record_id;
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
        Customer price: <PriceLabel cents={hasTax ? tax.subtotal_cents as number : lease.gross_cents} unit="total" />
      </p>
      <p className="hm-mono text-sm">{lease.catalog_id ?? lease.class_id}</p>
      <LeaseBillingFields lease={lease} />
      {hasTax ? <>
        <p>Original compute: <PriceLabel cents={tax.subtotal_cents as number} unit="total" /></p>
        <p>Original tax: <PriceLabel cents={tax.tax_cents as number} unit="total" /></p>
        <p>Original paid total: <PriceLabel cents={tax.total_cents as number} unit="total" /></p>
      </> : null}
      <p>Tax version: <span className="hm-mono text-sm">{hasTax ? tax.tax_version as string : "Not recorded"}</span></p>
      <p>Pricing ruleset version: <span className="hm-mono text-sm">{bound ? provenance.data?.ruleset_version ?? "Not recorded" : "Not recorded"}</span></p>
      <p>Throughput map version: <span className="hm-mono text-sm">{lease.kind === "p1_hardware" ? "Not applicable to hardware leases" : bound ? provenance.data?.throughput_map_version ?? "Not recorded" : "Not recorded"}</span></p>
      {provenance.isError || billing.isError ? <p role="alert">Receipt evidence could not be loaded. <button onClick={() => { void provenance.refetch(); void billing.refetch(); }}>Retry receipt evidence</button></p> : null}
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
  failed,
}: {
  entry: CatalogEntry | undefined;
  failed?: boolean;
}) {
  return (
    <div className="hm-panel">
      <h2>Lease summary</h2>
      {failed && (
        <p className="hm-fail">
          The lease did not complete. Try again or pick another model.
        </p>
      )}
      {entry ? (
        <>
          <p>{entry.artifact_name}</p>
          <p>
            Certified:{" "}
            <CatalogCertificationBadge entry={entry} />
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
          <th>USDC amount</th>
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
            <td className="hm-mono">
              {formatUsdcFromAtoms(lease.payment_amount_atoms) ?? "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
