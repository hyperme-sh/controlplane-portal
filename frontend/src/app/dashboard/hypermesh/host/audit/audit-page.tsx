"use client";

import Link from "next/link";

import {
  certifiedLabel,
  sellLabel,
  tunnelLabel,
} from "@/app/dashboard/hypermesh/brand-axes";
import {
  useHypermeshHosts,
  useHypermeshLeases,
  useHypermeshScorecards,
} from "@/hooks/use-hypermesh";
import { canUseHostSell } from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";

const WITNESS_STATUS =
  "curl -sS http://127.0.0.1:8015/api/v1/aiuditor/meta";

export function HostAuditPage() {
  const { data: controls } = usePortalControls();
  const canHost =
    canUseHostSell(controls) && Boolean(controls?.can_see_host_status);
  const hosts = useHypermeshHosts(canHost);
  const leases = useHypermeshLeases(Boolean(controls?.can_see_leases) || canHost);
  const scorecards = useHypermeshScorecards(canHost);
  const cards = scorecards.data?.items ?? [];
  const boxes = hosts.data ?? [];
  const rows = leases.data ?? [];

  return (
    <div className="space-y-6">
      <header>
        <h1>Audit</h1>
        <p className="hm-muted mt-1 text-sm">
          This box only. Lease audit and system posture. Fulfill and ticket
          mint stay on the operator console.
        </p>
      </header>

      <section className="hm-panel" aria-labelledby="hm-audit-system">
        <h2 id="hm-audit-system">System</h2>
        {hosts.isLoading ? (
          <p className="hm-muted text-sm">Loading hosts</p>
        ) : boxes.length === 0 ? (
          <p className="hm-muted text-sm">No hosts registered.</p>
        ) : (
          boxes.map((host) => (
            <div key={host.id} className="mt-3">
              <h3 className="hm-mono text-sm">{host.serial}</h3>
              <p>Certification: {certifiedLabel(host.path_b_state)}</p>
              <p>Sell: {sellLabel(host.sell_state)}</p>
              <p>Tunnel: {tunnelLabel(host)}</p>
              <p>Enrolled: {host.enrolled ? "yes" : "no"}</p>
            </div>
          ))
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-audit-leases">
        <h2 id="hm-audit-leases">Leases</h2>
        {leases.isLoading ? (
          <p className="hm-muted text-sm">Loading leases</p>
        ) : rows.length === 0 ? (
          <p className="hm-muted text-sm">No leases on this tenant.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Lease</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((lease) => (
                <tr key={lease.id}>
                  <td className="hm-mono text-xs">{lease.catalog_id ?? lease.class_id}</td>
                  <td>{lease.status}</td>
                  <td>
                    <Link href={`/dashboard/hypermesh/renter/leases/${lease.id}`}>
                      Open audit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-audit-scorecard">
        <h2 id="hm-audit-scorecard">Scorecard</h2>
        {cards.length === 0 ? (
          <p className="hm-muted text-sm">No measured sample. Tok/s stay unknown.</p>
        ) : (
          cards.map((card) => (
            <div key={card.id} className="mt-3">
              <h3 className="hm-mono text-sm">{card.catalog_id}</h3>
              <p>Pack: {card.prompt_pack}</p>
              <p>Runtime: {card.runtime}</p>
              <p>
                Decode tok/s:{" "}
                {card.decode_tok_s == null ? "unknown" : card.decode_tok_s}
              </p>
              <p>Sustained: {card.sustained ? "yes" : "no"}</p>
            </div>
          ))
        )}
      </section>

      <section className="hm-panel" aria-labelledby="hm-audit-witness">
        <h2 id="hm-audit-witness">Witness</h2>
        <p className="hm-muted mb-2 text-sm">
          Run this on the box. It prints role and writer. The snapshot stays
          on 127.0.0.1 and is not shown here.
        </p>
        <pre className="hm-mono whitespace-pre-wrap text-xs">{WITNESS_STATUS}</pre>
      </section>
    </div>
  );
}
