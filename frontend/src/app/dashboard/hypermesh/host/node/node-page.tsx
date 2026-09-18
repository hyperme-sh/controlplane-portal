"use client";

import {
  OwnerConsoleHint,
  StatusChips,
  UptimeHeartbeat,
} from "@/app/dashboard/hypermesh/components/host-panels";
import { certifiedLabel, CopyId, sellLabel } from "@/app/dashboard/hypermesh/brand-axes";
import { useHypermeshHosts } from "@/hooks/use-hypermesh";
import {
  canUseHostSell,
  sessionRoleFromControls,
} from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function HostNodePage() {
  const { data: controls } = usePortalControls();
  const role = sessionRoleFromControls(controls);
  const canHost =
    canUseHostSell(role) && Boolean(controls?.can_see_host_status);
  const hosts = useHypermeshHosts(canHost);
  return (
    <div className="space-y-6">
      <header>
        <h1>Node</h1>
      </header>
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
          <p>Path B: {certifiedLabel(host.path_b_state)}</p>
          <p>Sell: {sellLabel(host.sell_state)}</p>
          <p>
            Org <CopyId value={host.host_org_id} label="org id" />
          </p>
        </section>
      ))}
      <section className="hm-panel">
        <h2>Owner console</h2>
        <OwnerConsoleHint />
      </section>
    </div>
  );
}
