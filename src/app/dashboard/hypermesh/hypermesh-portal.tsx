"use client";

import Link from "next/link";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { showHostNav, showRenterNav } from "./role";

export function HypermeshPortal() {
  const { data, isLoading, isError, refetch } = usePortalControls();
  return (
    <div className="space-y-6">
      <h1>Overview</h1>
      {isLoading && <p role="status">Loading your workspace…</p>}
      {isError && <p role="alert">Couldn’t load your workspace. <button onClick={() => void refetch()}>Try again</button></p>}
      {data && !isError && (
        <nav aria-label="Workspace actions" className="grid gap-4 sm:grid-cols-2">
          {showRenterNav(data) && <Link className="hm-panel" href="/dashboard/hypermesh/renter/catalog">Browse compute</Link>}
          {data.can_see_leases && <Link className="hm-panel" href="/dashboard/hypermesh/renter/leases">Your leases</Link>}
          {showHostNav(data) && <Link className="hm-panel" href="/dashboard/hypermesh/host">Manage hosts</Link>}
          <Link className="hm-panel" href="/dashboard/hypermesh/enroll">Get started</Link>
        </nav>
      )}
    </div>
  );
}
