"use client";

import { ExperimentWelcome } from "@/components/experiment-welcome";

import Link from "next/link";
import { useNetworkAdministrationAvailable } from "@/components/configured-scope-sync";
import { FLEET_PAGE } from "./fleet/plane-api";
import { HostActivity, RentalActivity } from "./overview-activity";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { showHostNav, showRenterNav } from "./role";

export function HypermeshPortal() {
  const { data, isLoading, isError, refetch } = usePortalControls();
  const networkAdmin = useNetworkAdministrationAvailable();
  return (
    <div className="space-y-6">
      <ExperimentWelcome dashboard controlHeading="Overview" />
      {isLoading && <p role="status">Loading your workspace…</p>}
      {isError && <p role="alert">Couldn’t load your workspace. <button onClick={() => void refetch()}>Try again</button></p>}
      {networkAdmin && <Link className="hm-btn-link" href={FLEET_PAGE}>Benchmarks and fleet</Link>}
      {data && !isError && (
        <>
          <nav aria-label="Workspace actions" className="flex flex-wrap gap-x-5 gap-y-2">
            {showRenterNav(data) && <Link className="hm-btn-link" href="/dashboard/hypermesh/renter/catalog">Browse compute</Link>}
            {data.can_see_leases && <Link className="hm-btn-link" href="/dashboard/hypermesh/renter/leases">Your leases</Link>}
            {showHostNav(data) && <Link className="hm-btn-link" href="/dashboard/hypermesh/host">Manage hosts</Link>}
            {!data.can_see_leases && !showHostNav(data) && <Link href="/dashboard/hypermesh/enroll">Get started</Link>}
          </nav>
          {data.can_see_leases && <RentalActivity />}
          {showHostNav(data) && data.can_see_host_status && <HostActivity />}
        </>
      )}
    </div>
  );
}
