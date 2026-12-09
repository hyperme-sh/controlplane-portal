"use client";

import Link from "next/link";
import { useState } from "react";
import type { HypermeshLease } from "@/hooks/use-hypermesh";
import { useHypermeshLeases } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { useTenantSession } from "@/components/tenant-session-context";
import { PriceLabel } from "./price-label";

export function useRentalHistory() {
  const controls = usePortalControls();
  const session = useTenantSession();
  const allowed = Boolean(controls.data?.can_see_leases) && !controls.isError && !session.switching && !session.switchError && session.tokenKind === "tenant_session";
  const leases = useHypermeshLeases(allowed);
  let unavailable = null;
  if (session.switching) unavailable = <p role="status">Loading access…</p>;
  else if (session.switchError || controls.isError) unavailable = <p role="alert">Rental access is unavailable. <button onClick={() => session.switchError ? session.refresh?.() : void controls.refetch()}>Retry access</button></p>;
  else if (session.tokenKind !== "tenant_session") unavailable = <p>Select a scope to view rentals. <Link href="/dashboard">Return to overview</Link></p>;
  else if (!controls.data) unavailable = <p role="status">Loading access…</p>;
  else if (!allowed) unavailable = <p role="alert">You do not have access to rentals in this scope.</p>;
  else if (leases.isError) unavailable = <p role="alert">Rentals could not be loaded. <button onClick={() => void leases.refetch()}>Retry rentals</button></p>;
  else if (leases.data === undefined) unavailable = <p role="status">Loading rentals…</p>;
  return { rows: unavailable ? [] : leases.data ?? [], unavailable };
}

function createdTime(row: HypermeshLease) {
  const value = Date.parse(row.created_at);
  return Number.isFinite(value) ? value : 0;
}

export function RentalHistory({ rows, payment = false }: { rows: HypermeshLease[]; payment?: boolean }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const filtered = rows.filter(row => (!status || row.status === status) &&
    [row.id, row.catalog_id, row.class_id, row.device_id].some(value => value?.toLowerCase().includes(search.trim().toLowerCase())))
    .sort((a, b) => createdTime(b) - createdTime(a) || a.id.localeCompare(b.id));
  const pages = Math.max(1, Math.ceil(filtered.length / 20));
  const current = Math.min(page, pages - 1);
  if (!rows.length) return <p>No {payment ? "payments yet" : "leases"}. {!payment && <Link href="/dashboard/hypermesh/renter/catalog">Start from the catalog.</Link>}</p>;
  return <section className="space-y-4" aria-label={payment ? "Payment history" : "Rental history"}>
    <div className="flex flex-wrap gap-4">
      <label>Find rental <input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} placeholder="Model, machine or rental ID" /></label>
      <label>Status <select value={status} onChange={event => { setStatus(event.target.value); setPage(0); }}>
        <option value="">All statuses</option>
        {[...new Set(rows.map(row => row.status))].sort((a, b) => a.localeCompare(b)).map(value => <option key={value} value={value}>{value}</option>)}
      </select></label>
    </div>
    {!filtered.length ? <p>No matching rentals.</p> : <ul className="space-y-3">
      {filtered.slice(current * 20, (current + 1) * 20).map(row => <li key={row.id} className="hm-panel min-w-0 break-words">
        <Link className="break-all" href={payment ? `/dashboard/hypermesh/renter/receipts?lease=${encodeURIComponent(row.id)}` : `/dashboard/hypermesh/renter/leases/${encodeURIComponent(row.id)}`}>
          {row.catalog_id ?? row.class_id} · {row.id}
        </Link>
        <p>{Number.isFinite(Date.parse(row.created_at)) ? <time dateTime={row.created_at}>{new Date(row.created_at).toISOString().replace("T", " ").replace(".000Z", " UTC")}</time> : "Date unavailable"}</p>
        <p>Status: {row.status}</p>
        {row.device_id && <p className="break-all">Machine: {row.device_id}</p>}
        <p>Customer price: <PriceLabel cents={row.gross_cents} unit="total" /></p>
      </li>)}
    </ul>}
    <nav aria-label="History pages" className="flex flex-wrap items-center gap-4">
      <button disabled={current === 0} onClick={() => setPage(current - 1)}>Previous page</button>
      <span role="status">Page {current + 1} of {pages} · {filtered.length} rentals</span>
      <button disabled={current + 1 === pages} onClick={() => setPage(current + 1)}>Next page</button>
    </nav>
  </section>;
}
