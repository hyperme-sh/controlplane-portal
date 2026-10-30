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
  useHypermeshClasses,
  useHypermeshHosts,
  useHypermeshPathBDeviceRuns,
} from "@/hooks/use-hypermesh";
import { canUseHostSell } from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { canManageHost } from "@/lib/hypermesh-host-org";
import { useTenant } from "@/lib/tenant-context";

export function HostNodePage() {
  const { tenantId } = useTenant();
  const { data: controls } = usePortalControls();
  const canHost =
    canUseHostSell(controls) && Boolean(controls?.can_see_host_status);
  const hosts = useHypermeshHosts(canHost);
  const caller = useCallerHostOrg(canHost);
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
        <p className="hm-muted mt-1 text-sm">
          Box posture for this host. Tenant id is the same as enroll.
        </p>
      </header>
      {(tenantId || rows[0]?.tenant_id) && (
        <section className="hm-panel" aria-labelledby="hm-node-tenant">
          <h2 id="hm-node-tenant">Tenant id</h2>
          <p className="hm-mono break-all text-sm">
            HYPERMESH_TENANT_ID={tenantId || rows[0]?.tenant_id}
          </p>
        </section>
      )}
      <section className="hm-panel">
        <StatusChips hosts={hosts.data ?? []} />
        <div className="mt-3">
          <UptimeHeartbeat hosts={hosts.data ?? []} />
        </div>
      </section>
      {(hosts.data ?? []).map((host) => (
        <section key={host.id} className="hm-panel">
          <h2>{host.serial}</h2>
          <p>Class: {host.class_id}</p>
          <p>Certification: {certifiedLabel(host.path_b_state)}</p>
          <p>Sell: {sellLabel(host.sell_state)}</p>
          <p>Tunnel: {tunnelLabel(host)}</p>
          <p>
            Org <CopyId value={host.host_org_id} label="org id" />
          </p>
        </section>
      ))}
      {canHost && (hosts.data ?? []).filter(host => host.schedule_hold).map(host => (
        <HostHoldPanel
          key={host.id}
          deviceId={host.id}
          serial={host.serial}
          canClear={canManageHost(caller.data, host)}
        />
      ))}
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
