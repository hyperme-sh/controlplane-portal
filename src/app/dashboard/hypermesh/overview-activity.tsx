"use client";

import Link from "next/link";
import { useHostWorkloads, useHypermeshLeases, type HypermeshLease } from "@/hooks/use-hypermesh";

const finished = new Set(["ended", "failed", "refunded", "canceled", "cancelled"]);
const labels: Record<string, string> = {
  offered: "Offered", paid: "Paid", queued: "Queued", starting: "Starting",
  active: "Running", suspended: "Suspended", ended: "Ended", failed: "Failed", refunded: "Refunded",
};

function RentalRows({ leases }: { leases: HypermeshLease[] }) {
  return <ul className="divide-y divide-current/15">{leases.map(lease => {
    const date = new Date(lease.ended_at || lease.created_at);
    return <li key={lease.id} className="flex items-center justify-between gap-4 py-3">
      <Link className="min-w-0 break-words underline underline-offset-4" href={`/dashboard/hypermesh/renter/leases/${encodeURIComponent(lease.id)}`}>
        {lease.catalog_id || lease.class_id || "Rental"}
      </Link>
      <span className="shrink-0 text-right text-sm">
        {labels[lease.status] || lease.status}
        {Number.isFinite(date.getTime()) && <time className="hm-muted block" dateTime={date.toISOString()}>{date.toLocaleDateString(undefined, {month:"short", day:"numeric", year:"numeric"})}</time>}
      </span>
    </li>;
  })}</ul>;
}

export function RentalActivity() {
  const rentals = useHypermeshLeases(true);
  if (rentals.isError) return <p role="alert">Couldn’t load your rentals. <button onClick={() => void rentals.refetch()}>Retry rentals</button></p>;
  if (!rentals.data) return <p role="status">Loading your rentals…</p>;
  const newest = [...rentals.data].sort((a, b) => Date.parse(b.ended_at || b.created_at) - Date.parse(a.ended_at || a.created_at));
  const current = newest.filter(lease => !finished.has(lease.status));
  const recent = newest.filter(lease => finished.has(lease.status)).slice(0, 5);
  return <>
    <section className="hm-panel"><h2>Current rentals</h2>
      {current.length ? <RentalRows leases={current} /> : <p className="hm-muted">No current rentals.</p>}
    </section>
    {recent.length > 0 && <section className="hm-panel"><h2>Recent rentals</h2><RentalRows leases={recent} /></section>}
  </>;
}

export function HostActivity() {
  const hosts = useHostWorkloads();
  return <section className="hm-panel"><h2>On your hosts</h2>
    {hosts.isError ? <p role="alert">Couldn’t load host activity. <button onClick={() => void hosts.refetch()}>Retry</button></p>
    : !hosts.data ? <p role="status">Loading host activity…</p>
    : hosts.data.length ? <ul className="divide-y divide-current/15">{hosts.data.map(host => <li key={host.device_id} className="flex justify-between gap-4 py-3">
      <span>{host.host_name}</span><span className="text-sm">{host.running || host.awaiting_start
        ? [host.running && `${host.running} running`, host.awaiting_start && `${host.awaiting_start} awaiting start`].filter(Boolean).join(" · ")
        : "No current rentals"}</span>
    </li>)}</ul> : <p className="hm-muted">No enrolled hosts.</p>}
  </section>;
}
