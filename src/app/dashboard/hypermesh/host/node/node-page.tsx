"use client";

import { HostHoldPanel } from "@/app/dashboard/hypermesh/components/host-hold-panel";

import {
  OwnerConsoleHint,
  StatusChips,
  UptimeHeartbeat,
} from "@/app/dashboard/hypermesh/components/host-panels";
import {
  HostDevicePicker,
  PathBDeviceContext,
  PathBRunsTable,
  useSelectedHostId,
} from "@/app/dashboard/hypermesh/components/path-b-panels";
import {
  certifiedLabel,
  CopyId,
  sellLabel,
  tunnelLabel,
} from "@/app/dashboard/hypermesh/brand-axes";
import {
  useCallerHostOrg,
  useCreateSellPause,
  useHypermeshClasses,
  useOwnedHosts,
  useHypermeshPathBDeviceRuns,
} from "@/hooks/use-hypermesh";
import { canUseHostSell } from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { canManageHost } from "@/lib/hypermesh-host-org";
import Link from "next/link";

export function HostNodePage() {
  const { data: controls } = usePortalControls();
  const canHost =
    canUseHostSell(controls) && Boolean(controls?.can_see_host_status);
  const hosts = useOwnedHosts(canHost);
  const caller = useCallerHostOrg(canHost);
  const pause = useCreateSellPause();
  const classes = useHypermeshClasses();
  const rows = hosts.data ?? [];
  const { selectedId, setSelectedId, selected } = useSelectedHostId(rows);
  const pathB = useHypermeshPathBDeviceRuns(selectedId, canHost);
  const hardwareClass = (classes.data ?? []).find(
    (row) => row.id === (pathB.data?.class_id ?? selected?.class_id)
  );
  return (
    <div className="space-y-6">
      <header>
        <h1>Node</h1>
        <Link href="/dashboard/hypermesh/host">All hosts</Link>
      </header>
      {hosts.isError && <p role="alert">Couldn’t load your hosts. <button onClick={() => void hosts.refetch()}>Retry</button></p>}
      <section className="hm-panel">
        <StatusChips hosts={selected ? [selected] : []} />
        <div className="mt-3">
          <UptimeHeartbeat hosts={selected ? [selected] : []} />
        </div>
      </section>
      {selected && (
        <section key={selected.id} className="hm-panel">
          <h2>{selected.serial}</h2>
          <Link href={`/dashboard/hypermesh/host/audit?device=${encodeURIComponent(selected.id)}`}>View this host’s activity</Link>
          <p>Class: {selected.class_id}</p>
          <p>Certification: {certifiedLabel(selected.path_b_state)}</p>
          <p>Sell: {sellLabel(selected.sell_state)}</p>
          {canHost && selected.enrolled && selected.sell_state === "paused" &&
            !selected.last_heartbeat_at && canManageHost(caller.data, selected) && (
              <button
                type="button"
                className="hm-btn"
                disabled={pause.isPending}
                onClick={() => pause.mutate({ device_id: selected.id })}
              >
                Keep selling paused
              </button>
          )}
          <p>Tunnel: {tunnelLabel(selected)}</p>
          <p>
            Org <CopyId value={selected.host_org_id} label="org id" />
          </p>
        </section>
      )}
      {canHost && selected?.schedule_hold && (
        <HostHoldPanel
          key={selected.id}
          deviceId={selected.id}
          serial={selected.serial}
          canClear={canManageHost(caller.data, selected)}
        />
      )}
      {canHost && (
        <section className="hm-panel" aria-labelledby="hm-host-path-b">
          <h2 id="hm-host-path-b">AGX bench history</h2>
          {hosts.isLoading ? (
            <p className="hm-muted text-sm">Loading hosts</p>
          ) : (
            <HostDevicePicker
              hosts={rows}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          )}
          <div className="mt-3">
            <PathBDeviceContext
              envelope={pathB.data}
              host={selected}
              hardwareClass={hardwareClass}
            />
          </div>
          <div className="mt-3">
            {pathB.isPending ? (
              <p className="hm-muted text-sm">Loading AGX bench runs</p>
            ) : (
              <PathBRunsTable runs={pathB.data?.runs ?? []} />
            )}
          </div>
        </section>
      )}
      <section className="hm-panel">
        <h2>Owner console</h2>
        <OwnerConsoleHint />
      </section>
    </div>
  );
}
