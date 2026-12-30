"use client";

import { HostHoldPanel } from "@/app/dashboard/hypermesh/components/host-hold-panel";

import Link from "next/link";

import {
  OwnerConsoleHint,
  SellPauseToggle,
  StatusChips,
  UptimeHeartbeat,
} from "@/app/dashboard/hypermesh/components/host-panels";
import {
  useCallerHostOrg,
  useCreateSellPause,
  useCreateSellResume,
  useOwnedHosts,
  useHostPrivacy,
  type HostStatus,
} from "@/hooks/use-hypermesh";
import { canUseHostSell } from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { canManageHost } from "@/lib/hypermesh-host-org";

export function HostHome() {
  const { data: controls } = usePortalControls();
  const canHost =
    canUseHostSell(controls) && Boolean(controls?.can_see_host_status);
  const hosts = useOwnedHosts(canHost);
  const caller = useCallerHostOrg(canHost);
  const listed = hosts.data ?? [];
  const owned = listed.filter((host) => !host.archived_at && caller.data?.host_org_id &&
    host.host_org_id === caller.data.host_org_id);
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
          {canHost && <Link className="hm-btn-link" href="/dashboard/hypermesh/host/earnings">Earnings</Link>}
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
          {owned.length > 0 && (
            <div className="mt-4 space-y-3">
              <h3>Private hosting</h3>
              <p id="private-help" className="hm-muted text-sm">
                Keep a host for yourself and approved members. Current leases finish normally.
                Turning this off allows new rentals when the host is eligible.
              </p>
              {owned.map((host) => <HostPrivacy key={host.id} host={host} />)}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function HostPrivacy({ host }: { host: HostStatus }) {
  const { choice, change } = useHostPrivacy(host.id);
  const name = host.host_name || host.serial;
  if (choice.isError) {
    return <p role="alert">Couldn’t load privacy for {name}.{" "}
      <button type="button" onClick={() => void choice.refetch()}>Retry</button>
    </p>;
  }
  if (choice.data === undefined) return <p role="status">Loading privacy for {name}…</p>;
  return (
    <div className="space-y-1">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          role="switch"
          aria-describedby="private-help"
          checked={choice.data}
          disabled={change.isPending || choice.isFetching}
          onChange={(event) => change.mutate(event.currentTarget.checked)}
        />
        Keep {name} private
      </label>
      {change.isError && <p role="alert">Couldn’t update privacy for {name}. Please try again.</p>}
    </div>
  );
}
