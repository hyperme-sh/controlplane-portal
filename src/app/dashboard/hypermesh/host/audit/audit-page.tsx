"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useOwnedHosts, useHostWorkloads } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { canUseHostSell } from "../../role";
import { certifiedLabel, sellLabel, tunnelLabel } from "../../brand-axes";

function OwnedHostActivity() {
  const device = useSearchParams().get("device");
  const inventory = useOwnedHosts(true);
  const workloads = useHostWorkloads();
  if (inventory.isError) return <p role="alert">Couldn’t load your hosts. <button onClick={() => void inventory.refetch()}>Retry</button></p>;
  if (!inventory.data) return <p role="status">Loading your hosts…</p>;
  const hosts = device ? inventory.data.filter(host => host.id === device) : inventory.data;
  if (!hosts.length) return <p>{device ? "Host not found." : "No registered hosts."}</p>;
  return <>{hosts.map(host => {
    const work = workloads.data?.find(row => row.device_id === host.id);
    return <section key={host.id} className="hm-panel">
      <h2>{device ? host.host_name || host.serial : <Link href={`/dashboard/hypermesh/host/audit?device=${encodeURIComponent(host.id)}`}>{host.host_name || host.serial}</Link>}</h2>
      <p>Certification: {certifiedLabel(host.path_b_state)}</p>
      <p>Sell: {sellLabel(host.sell_state)}</p>
      <p>Tunnel: {tunnelLabel(host)}</p>
      {!host.enrolled ? <p>Awaiting enrollment.</p> : workloads.isError ? <p role="alert">Couldn’t load workload counts. <button onClick={() => void workloads.refetch()}>Retry activity</button></p>
        : !workloads.data ? <p role="status">Loading activity…</p>
        : work ? <p>{work.running} running · {work.awaiting_start} awaiting start</p> : <p>Activity unavailable.</p>}
    </section>;
  })}</>;
}

export function HostAuditPage() {
  const controls = usePortalControls();
  return <div className="space-y-6">
    <header><h1>Host activity</h1><Link href="/dashboard/hypermesh/host">All hosts</Link></header>
    {controls.isError ? <p role="alert">Couldn’t load host access. <button onClick={() => void controls.refetch()}>Retry</button></p>
      : !controls.data ? <p role="status">Loading host access…</p>
      : canUseHostSell(controls.data) && controls.data.can_see_host_status ? <OwnedHostActivity /> : <p>Host access required.</p>}
  </div>;
}
