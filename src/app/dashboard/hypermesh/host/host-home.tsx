"use client";

import { HostHoldPanel } from "@/app/dashboard/hypermesh/components/host-hold-panel";

import Link from "next/link";

import {
  ActiveTicket,
  EarningsCard,
  OwnerConsoleHint,
  SellPauseToggle,
  StatusChips,
  UptimeHeartbeat,
} from "@/app/dashboard/hypermesh/components/host-panels";
import {
  useCallerHostOrg,
  useCreateSellPause,
  useCreateSellResume,
  useHypermeshHosts,
  useHypermeshLeases,
  useHypermeshPayouts,
} from "@/hooks/use-hypermesh";
import { canUseHostSell } from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { canManageHost } from "@/lib/hypermesh-host-org";
import { useTenant } from "@/lib/tenant-context";

export function HostHome() {
  const { tenantId } = useTenant();
  const { data: controls } = usePortalControls();
  const canHost =
    canUseHostSell(controls) && Boolean(controls?.can_see_host_status);
  const hosts = useHypermeshHosts(canHost);
  // The tenant's host list includes other organizations' boxes.
  const caller = useCallerHostOrg(canHost);
  const listed = hosts.data ?? [];
  const boxTenant =
    tenantId?.trim() ||
    listed.find((row) => row.tenant_id?.trim())?.tenant_id ||
    null;
  const leases = useHypermeshLeases(Boolean(controls?.can_see_leases) || canHost);
  const payouts = useHypermeshPayouts(canHost);
  const pause = useCreateSellPause();
  const resume = useCreateSellResume();

  return (
    <div className="space-y-6">
      <header>
        <h1>Host</h1>
        {canHost && <Link href="/dashboard/hypermesh/host/payouts">Set up payouts</Link>}
        <p className="hm-muted mt-1 text-sm">
          Manage your machines, check their readiness and review earnings.
        </p>
      </header>
      <section className="hm-panel" aria-labelledby="hm-host-box">
        <h2 id="hm-host-box">For the box</h2>
        <p className="hm-muted mb-2 text-sm">
          Download the host installer from hyperme.sh and run it on your machine.
          Sign in when prompted, then follow its link here to approve the installation.
        </p>
        {boxTenant ? (
          <p className="hm-mono mb-2 break-all text-xs">
            HYPERMESH_TENANT_ID={boxTenant}
          </p>
        ) : null}
        <p>
          <Link href="/dashboard/hypermesh/host/enroll">Open enroll</Link>
          {" · "}
          <Link href="/dashboard/hypermesh/host/audit">Open audit</Link>
        </p>
      </section>
      <section className="hm-panel" aria-labelledby="hm-host-status">
        <h2 id="hm-host-status">Status</h2>
        {hosts.isLoading ? (
          <p className="hm-muted text-sm">Loading hosts</p>
        ) : hosts.isError ? (
          <p role="alert">We couldn’t load your hosts. <button onClick={() => void hosts.refetch()}>Retry hosts</button></p>
        ) : (
          <StatusChips hosts={hosts.data ?? []} />
        )}
      </section>
      {canHost && (hosts.data ?? []).filter(host => host.schedule_hold).map(host => (
        <HostHoldPanel
          key={host.id}
          deviceId={host.id}
          serial={host.serial}
          canClear={canManageHost(caller.data, host)}
        />
      ))}
      <section className="hm-panel" aria-labelledby="hm-host-hb">
        <h2 id="hm-host-hb">Heartbeat</h2>
        <UptimeHeartbeat hosts={hosts.data ?? []} />
      </section>
      <section className="hm-panel" aria-labelledby="hm-host-ticket">
        <h2 id="hm-host-ticket">Active ticket</h2>
        <ActiveTicket hosts={hosts.data ?? []} leases={leases.data ?? []} />
      </section>
      <section className="hm-panel" aria-labelledby="hm-host-earn">
        <h2 id="hm-host-earn">Earnings</h2>
        <EarningsCard
          payouts={payouts.data?.items ?? []}
          payoutsMissing={Boolean(payouts.data?.endpointMissing)}
          leases={leases.data ?? []}
        />
      </section>
      <section className="hm-panel" aria-labelledby="hm-host-path-b">
        <h2 id="hm-host-path-b">Host certification</h2>
        <p className="hm-muted mb-2 text-sm">
          AGX bench runs for this host. Table only.
        </p>
        <p>
          <Link href="/dashboard/hypermesh/performance">Open performance</Link>
        </p>
      </section>
      <section className="hm-panel" aria-labelledby="hm-host-owner">
        <h2 id="hm-host-owner">Owner console</h2>
        <OwnerConsoleHint />
      </section>
      {canHost && (
        <section className="hm-panel" aria-labelledby="hm-host-pause">
          <h2 id="hm-host-pause">Sell pause</h2>
          <SellPauseToggle
            hosts={listed.filter((host) => canManageHost(caller.data, host))}
            allowed={canHost}
            pending={pause.isPending || resume.isPending}
            onPause={(deviceId) => pause.mutate({ device_id: deviceId })}
            onResume={(deviceId) => resume.mutate({ device_id: deviceId })}
          />
        </section>
      )}
    </div>
  );
}
