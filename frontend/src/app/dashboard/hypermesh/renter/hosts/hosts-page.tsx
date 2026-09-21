"use client";

import Link from "next/link";

import { HostsTable } from "@/app/dashboard/hypermesh/components/renter-panels";
import { canStartRenterCheckout } from "@/app/dashboard/hypermesh/role";
import { useHypermeshRenterHosts } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function RenterHostsPage() {
  const { data: controls } = usePortalControls();
  const canBrowse = canStartRenterCheckout(controls);
  const hosts = useHypermeshRenterHosts(null, canBrowse);

  return (
    <div className="space-y-6">
      <header>
        <h1>Hosts</h1>
        <p className="hm-muted mt-1 text-sm">
          Boxes a renter may choose. Public label only. Reserve from the
          catalog or Your Model.
        </p>
      </header>
      <section className="hm-panel">
        {!canBrowse ? (
          <p className="hm-muted text-sm">
            Host list needs a renter grant.{" "}
            <Link href="/dashboard/hypermesh/enroll">Get started</Link>
          </p>
        ) : hosts.isLoading ? (
          <p className="hm-muted text-sm">Loading hosts</p>
        ) : (
          <HostsTable hosts={hosts.data ?? []} />
        )}
      </section>
      <p className="text-sm">
        <Link href="/dashboard/hypermesh/renter/catalog">Full Model catalog</Link>
        {" · "}
        <Link href="/dashboard/hypermesh/renter/hardware">Your Model</Link>
      </p>
    </div>
  );
}
