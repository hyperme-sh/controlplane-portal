"use client";

import Link from "next/link";

import {
  sellLabel,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import { HostCertificationBadge } from "./certification-badge";
import { PriceLabel } from "@/app/dashboard/hypermesh/components/price-label";
import {
  useHypermeshCatalog,
  type HostStatus,
  type PayoutDue,
} from "@/hooks/use-hypermesh";

export function StatusChips({ hosts }: { hosts: HostStatus[] }) {
  const catalog = useHypermeshCatalog();
  const names = new Map(
    (catalog.data ?? []).map((entry) => [entry.id, entry.artifact_name])
  );
  if (hosts.length === 0) {
    return <p className="hm-muted text-sm">No hosts enrolled.</p>;
  }
  return (
    <div className="hm-chip-stack">
      {hosts.map((host) => {
        const online = host.enrolled && Boolean(host.last_heartbeat_at);
        const sell = sellLabel(host.sell_state);
        const models = host.certified_catalog_ids ?? [];
        return (
          <div key={host.id} className="hm-chips" aria-label={`status ${host.serial}`}>
            <span className={host.enrolled ? "hm-chip hm-pass" : "hm-chip hm-hold"}>
              {host.enrolled ? "enrolled" : "not enrolled"}
            </span>
            <span className={online ? "hm-chip hm-pass" : "hm-chip hm-hold"}>
              {online ? "online" : "offline"}
            </span>
            <HostCertificationBadge host={host} />
            <span className={sell === "selling" ? "hm-chip hm-pass" : "hm-chip hm-hold"}>
              {sell}
            </span>
            {models.map((id) => (
              <span key={id} className="hm-chip hm-pass">
                {names.get(id) ?? id} Certified
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function UptimeHeartbeat({ hosts }: { hosts: HostStatus[] }) {
  const { reader } = useBrand();
  const host = hosts[0];
  if (!host) return <p className="hm-muted text-sm">No heartbeat yet.</p>;
  return (
    <p className="hm-mono text-sm">
      {reader === "ai" ? "last_heartbeat_at" : "Last heartbeat"}:{" "}
      {host.last_heartbeat_at ?? "—"}
      {host.last_uptime_s != null ? ` · ${host.last_uptime_s}s` : ""}
    </p>
  );
}

export function EarningsCard({ payouts, selectedId }: { payouts: PayoutDue[]; selectedId?: string | null }) {
  const selected = selectedId ? payouts.find(row => row.lease_id === selectedId) : undefined;
  if (selectedId) return <div className="space-y-3">
    <Link href="/dashboard/hypermesh/host/earnings">All earnings</Link>
    {selected ? <>
      <h2>Payout for rental <span className="break-all">{selected.lease_id}</span></h2>
      <p>Status: {selected.status ?? "pending"}</p>
      <p>Gross: <PriceLabel cents={selected.gross_cents} unit="total" empty="Unknown" /></p>
      <p>Processing fee: <PriceLabel cents={selected.stripe_cut_cents} unit="total" empty="Unknown" /></p>
      <p>Platform fee: <PriceLabel cents={selected.platform_take_cents} unit="total" empty="Unknown" /></p>
      <p>Host net: <PriceLabel cents={selected.net_cents} unit="total" empty="Unknown" /></p>
      {selected.take_bps != null && <p>Platform rate: {selected.take_bps / 100}%</p>}
    </> : <p>Payout unavailable.</p>}
  </div>;
  if (!payouts.length) return <p>No earnings yet.</p>;
  const pending = payouts.filter(row => (row.status ?? "pending") === "pending");
  const settled = payouts.filter(row => row.status === "settled");
  return <div className="space-y-4">
    <p>Pending payouts are owed, not sent. Settled amounts follow the host payout status.</p>
    <p>Pending net: <PriceLabel cents={sumNet(pending)} unit="total" empty="Incomplete — net amount unavailable" /></p>
    <p>Settled net: <PriceLabel cents={sumNet(settled)} unit="total" empty="Incomplete — net amount unavailable" /></p>
    <ul className="space-y-3">
      {payouts.map(row => <li key={row.lease_id} className="min-w-0 break-words">
        <Link className="break-all" href={`/dashboard/hypermesh/host/earnings?lease=${encodeURIComponent(row.lease_id)}`}>{row.lease_id}</Link>
        <p>Status: {row.status ?? "pending"}</p>
        <p>Host net: <PriceLabel cents={row.net_cents} unit="total" empty="Unknown" /></p>
      </li>)}
    </ul>
  </div>;
}

function sumNet(rows: PayoutDue[]): number | null {
  if (rows.some(row => row.net_cents == null || !Number.isSafeInteger(row.net_cents))) return null;
  const total = rows.reduce((sum, row) => sum + (row.net_cents as number), 0);
  return Number.isSafeInteger(total) ? total : null;
}

export function OwnerConsoleHint() {
  return (
    <p className="hm-muted text-sm">
      Disk and image stay on the owner console on the box. This portal does not
      mount local disk.
    </p>
  );
}

export function SellPauseToggle({
  hosts,
  allowed,
  pending,
  onPause,
  onResume,
}: {
  hosts: HostStatus[];
  allowed: boolean;
  pending: boolean;
  onPause: (deviceId: string) => void;
  onResume: (deviceId: string) => void;
}) {
  if (!allowed) return null;
  const target = hosts[0];
  if (!target) return null;
  const paused = target.sell_state === "paused";
  return (
    <button
      type="button"
      className="hm-btn"
      disabled={pending}
      onClick={() => (paused ? onResume(target.id) : onPause(target.id))}
    >
      {paused ? "Resume selling" : "Pause selling"}
    </button>
  );
}
