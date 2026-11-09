"use client";

import Link from "next/link";
import { ArrowRight, Cpu, List, Server } from "lucide-react";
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
        <nav aria-label="Workspace actions" className="hm-workspace-actions">
          {showRenterNav(data) && (
            <Link href="/dashboard/hypermesh/renter/catalog" className="hm-workspace-action" aria-labelledby="action-catalog">
              <Cpu aria-hidden="true" />
              <span><strong id="action-catalog">Browse compute</strong><small>Compare models, certified hosts, and rental prices.</small></span>
              <ArrowRight aria-hidden="true" />
            </Link>
          )}
          {data.can_see_leases && (
            <Link href="/dashboard/hypermesh/renter/leases" className="hm-workspace-action" aria-labelledby="action-leases">
              <List aria-hidden="true" />
              <span><strong id="action-leases">Your leases</strong><small>Check lease status and open your receipts.</small></span>
              <ArrowRight aria-hidden="true" />
            </Link>
          )}
          {showHostNav(data) && (
            <Link href="/dashboard/hypermesh/host" className="hm-workspace-action" aria-labelledby="action-hosts">
              <Server aria-hidden="true" />
              <span><strong id="action-hosts">Manage hosts</strong><small>Enroll machines and manage their availability.</small></span>
              <ArrowRight aria-hidden="true" />
            </Link>
          )}
          <Link className="hm-workspace-join" href="/dashboard/hypermesh/enroll">Get started</Link>
        </nav>
      )}
    </div>
  );
}
