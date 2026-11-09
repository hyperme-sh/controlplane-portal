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

export function HostHome() {
  const { data: controls } = usePortalControls();
  const canHost =
    canUseHostSell(controls) && Boolean(controls?.can_see_host_status);
  const hosts = useHypermeshHosts(canHost);
  // The tenant's host list includes other organizations' boxes.
  const caller = useCallerHostOrg(canHost);
  const listed = hosts.data ?? [];
  const leases = useHypermeshLeases(Boolean(controls?.can_see_leases) || canHost);
  const payouts = useHypermeshPayouts(canHost);
  const pause = useCreateSellPause();
  const resume = useCreateSellResume();

  return (
    <div className="space-y-6">
      <header>
        <h1>Host</h1>
        {canHost && <Link href="/dashboard/hypermesh/host/payouts">Set up payouts</Link>}
        <nav aria-label="Host actions" className="mt-3 flex flex-wrap gap-4">
          <Link className="hm-btn-link" href="/dashboard/hypermesh/host/enroll">Enroll a host</Link>
          <Link className="hm-btn-link" href="/dashboard/hypermesh/host/audit">View host activity</Link>
        </nav>
      </header>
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
        <p>
          <Link href="/dashboard/hypermesh/performance">View benchmark results</Link>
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
