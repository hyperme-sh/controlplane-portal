"use client";

import {
  HostDevicePicker,
  PathBDeviceContext,
  PathBHostHold,
  PathBRunsTable,
  useSelectedHostId,
} from "@/app/dashboard/hypermesh/components/path-b-panels";
import { canUseHostSell } from "@/app/dashboard/hypermesh/role";
import {
  useHypermeshClasses,
  useHypermeshHosts,
  useHypermeshPathBDeviceRuns,
} from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function PerformancePage() {
  const { data: controls } = usePortalControls();
  const canHost =
    canUseHostSell(controls) && Boolean(controls?.can_see_host_status);
  const hosts = useHypermeshHosts(canHost);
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
        <p className="hm-signal text-xs uppercase tracking-widest">
          Host certification
        </p>
        <h1>Performance</h1>
        <p className="hm-muted mt-1 text-sm">
          AGX bench runs for the selected host. Table only. Graphs hold.
        </p>
      </header>
      {!canHost ? (
        <section className="hm-panel">
          <PathBHostHold />
        </section>
      ) : (
        <>
          <section className="hm-panel" aria-labelledby="hm-perf-host">
            <h2 id="hm-perf-host">Host</h2>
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
          </section>
          <section className="hm-panel" aria-labelledby="hm-perf-runs">
            <h2 id="hm-perf-runs">Runs</h2>
            {pathB.isPending ? (
              <p className="hm-muted text-sm">Loading AGX bench runs</p>
            ) : (
              <PathBRunsTable runs={pathB.data?.runs ?? []} />
            )}
          </section>
        </>
      )}
    </div>
  );
}
