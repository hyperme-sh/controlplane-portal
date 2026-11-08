"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import {
  BrandControls,
  BrandProvider,
  useBrand,
  useOptionalBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import {
  EarningsCard,
  StatusChips,
} from "@/app/dashboard/hypermesh/components/host-panels";
import {
  CatalogStrip,
  LeasesTable,
  PAY_MOTION_COPY,
} from "@/app/dashboard/hypermesh/components/renter-panels";
import {
  canStartRenterCheckout,
  canUseHostSell,
  checkoutHoldCopy,
  showHostNav,
  showRenterNav,
} from "@/app/dashboard/hypermesh/role";
import { useTenantSession } from "@/components/tenant-session-context";
import {
  useHypermeshCatalog,
  useHypermeshHosts,
  useHypermeshLeases,
  useHypermeshPayouts,
} from "@/hooks/use-hypermesh";
import { useSelectedNetworkAdministration } from "@/components/configured-scope-sync";
import { useDashboardMetrics } from "@/hooks/use-dashboard-metrics";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import {
  CHECKOUT_NEEDS_TENANT_SESSION,
  checkoutMayStart,
} from "@/lib/tenant-session";

export function HypermeshPortal() {
  const existing = useOptionalBrand();
  if (existing) {
    return <PortalBody showBrand={false} />;
  }
  return (
    <BrandProvider>
      <PortalFrame>
        <PortalBody />
      </PortalFrame>
    </BrandProvider>
  );
}

function TenantDirectoryCounts() {
  const { data, isError } = useDashboardMetrics();
  return <section className="hm-panel" aria-label="Tenant directory">
    <h2>Tenant directory</h2>
    {isError ? <p role="alert">Could not load tenant counts.</p> :
      <dl>
        <dt>Total users</dt><dd>{data?.total_users ?? "—"}</dd>
        <dt>Joined (all time)</dt><dd>{data?.joined_users ?? "—"}</dd>
      </dl>}
  </section>;
}

function PortalFrame({ children }: { children: ReactNode }) {
  const { ground, reader } = useBrand();
  return (
    <div className="hm-instrument" data-ground={ground} data-reader={reader}>
      {children}
    </div>
  );
}

function PortalBody({ showBrand = true }: { showBrand?: boolean }) {
  const { data: controls, isLoading: controlsLoading, isError: controlsError, refetch: retryControls } = usePortalControls();
  const { switching, switchError } = useTenantSession();
  const sessionReady = checkoutMayStart(getEdgeAuthSnapshot());
  const allowCheckout = canStartRenterCheckout(controls);
  const hostOn = showHostNav(controls);
  const renterOn = showRenterNav(controls);
  const canHost = canUseHostSell(controls) && Boolean(controls?.can_see_host_status);
  const showTenantCounts = useSelectedNetworkAdministration();
  const catalog = useHypermeshCatalog();
  const leases = useHypermeshLeases(
    Boolean(controls?.can_see_leases) || allowCheckout || canHost
  );
  const hosts = useHypermeshHosts(canHost);
  const payouts = useHypermeshPayouts(canHost);

  return (
    <div className="space-y-6">
      <header>
        <p className="hm-signal text-xs uppercase tracking-widest">Hypermesh portal</p>
        <h1>Overview</h1>
        <p className="hm-muted mt-1 text-sm">
          Rent compute, manage your hosts, and track your leases in one place.
          You can be both a renter and a host.
        </p>
        {showBrand ? <BrandControls /> : null}
      </header>

      {showTenantCounts && <TenantDirectoryCounts />}
      {controlsError && <p role="alert">We couldn’t load your memberships. <button onClick={() => void retryControls()}>Try again</button></p>}
      {controlsLoading ? (
        <p className="hm-muted text-sm">Loading your dashboard…</p>
      ) : (
        <>
          <section className="hm-panel" aria-labelledby="hm-desk-start">
            <h2 id="hm-desk-start">Get started</h2>
            <p className="hm-muted mb-2 text-sm">
              Choose what you want to do. Joining as a host also enables renting.
              Installing a host is a separate step that you approve.
            </p>
            <p>
              <Link href="/dashboard/hypermesh/enroll?as=renter">Rent compute</Link>
              {" · "}<Link href="/dashboard/hypermesh/enroll?as=host">Host compute</Link>
              {" · "}<Link href="/dashboard/hypermesh/enroll">Open Get started</Link>
            </p>
          </section>

          {renterOn && (
            <section className="hm-panel" aria-labelledby="hm-desk-pick">
              <h2 id="hm-desk-pick">Model and host</h2>
              <p className="hm-muted mb-2 text-sm">
                Choose a model and an available host, then review the price before starting a lease.
              </p>
              {catalog.isLoading ? (
                <p className="hm-muted text-sm">Loading catalog</p>
              ) : catalog.isError ? (
                <p role="alert">We couldn’t load the model catalog. <button onClick={() => void catalog.refetch()}>Retry catalog</button></p>
              ) : (
                <CatalogStrip entries={catalog.data ?? []} />
              )}
              <p className="mt-3">
                <Link href="/dashboard/hypermesh/renter/catalog">Open catalog</Link>
                {" · "}
                <Link href="/dashboard/hypermesh/renter/hosts">Open hosts</Link>
                {" · "}
                <Link href="/dashboard/hypermesh/renter/hardware">Your Model</Link>
              </p>
            </section>
          )}

          <section className="hm-panel" aria-labelledby="hm-desk-pay">
            <h2 id="hm-desk-pay">Payment</h2>
            <p className="hm-muted mb-2 text-sm">{PAY_MOTION_COPY}</p>
            {allowCheckout && switching && (
              <p className="hm-muted text-sm">Waiting for tenant session</p>
            )}
            {allowCheckout && !switching && !sessionReady && (
              <p className="hm-hold text-sm">
                {switchError || CHECKOUT_NEEDS_TENANT_SESSION}{" "}
                <Link href="/dashboard/hypermesh/enroll">Get started</Link>
              </p>
            )}
            {allowCheckout && sessionReady && (
              <p className="text-sm">
                Review pricing and payment in the{" "}
                <Link href="/dashboard/hypermesh/renter/catalog">catalog</Link>.
                Payment is part of starting a lease.
              </p>
            )}
            {!allowCheckout && (
              <p className="hm-muted text-sm">{checkoutHoldCopy(controls)}</p>
            )}
          </section>

          <section className="hm-panel" aria-labelledby="hm-desk-lease">
            <h2 id="hm-desk-lease">Lease and billing</h2>
            <p className="hm-muted mb-2 text-sm">
              Track active and completed leases. View your payment history in receipts.
            </p>
            {leases.isLoading ? (
              <p className="hm-muted text-sm">Loading leases</p>
            ) : leases.isError ? (
              <p role="alert">We couldn’t load your leases. <button onClick={() => void leases.refetch()}>Retry leases</button></p>
            ) : (
              <LeasesTable leases={leases.data ?? []} />
            )}
          </section>

          {hostOn && (
            <section className="hm-panel" aria-labelledby="hm-desk-host">
              <h2 id="hm-desk-host">Host</h2>
              <p className="hm-muted mb-2 text-sm">
                Monitor your machines, availability and earnings. To add a machine, run the downloaded installer and approve its request here.
              </p>
              {hosts.isLoading ? (
                <p className="hm-muted text-sm">Loading hosts</p>
              ) : hosts.isError ? (
                <p role="alert">We couldn’t load your hosts. <button onClick={() => void hosts.refetch()}>Retry hosts</button></p>
              ) : (
                <StatusChips hosts={hosts.data ?? []} />
              )}
              <div className="mt-3">
                {payouts.isLoading ? <p role="status">Loading earnings…</p> : payouts.isError ? <p role="alert">We couldn’t load your earnings. <button onClick={() => void payouts.refetch()}>Retry earnings</button></p> : <EarningsCard
                  payouts={payouts.data?.items ?? []}
                  payoutsMissing={Boolean(payouts.data?.endpointMissing)}
                  leases={leases.data ?? []}
                />}
              </div>
              <p className="mt-3">
                <Link href="/dashboard/hypermesh/host">Open host home</Link>
                {" · "}
                <Link href="/dashboard/hypermesh/host/enroll">Open enroll</Link>
                {" · "}
                <Link href="/dashboard/hypermesh/performance">
                  Open performance
                </Link>
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
