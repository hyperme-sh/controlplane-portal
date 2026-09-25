"use client";

import {
  certifiedLabel,
  CopyId,
  sellLabel,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import { PriceLabel } from "@/app/dashboard/hypermesh/components/price-label";
import {
  useHypermeshCatalog,
  type HostStatus,
  type HypermeshLease,
  type PayoutDue,
} from "@/hooks/use-hypermesh";

// TODO: read HYPERMESH_TAKE_BPS_P1 / HYPERMESH_TAKE_BPS_P2 from an API field.
// money.ts does not carry the fee. This sentence is a provisional flat 8% and
// will not follow a config change until that field exists.
const TAKE_COPY =
  "After Stripe, Hypermesh takes 8% on Your Model and Full Model. Figures are host net.";

export function StatusChips({ hosts }: { hosts: HostStatus[] }) {
  const catalog = useHypermeshCatalog();
  const names = new Map(
    (catalog.data ?? []).map((entry) => [entry.id, entry.artifact_name])
  );
  if (hosts.length === 0) {
    return <p className="hm-muted text-sm">No hosts enrolled.</p>;
  }
  return (
    <div className="hm-chip-stack">
      {hosts.map((host) => {
        const online = host.enrolled && Boolean(host.last_heartbeat_at);
        const certified = certifiedLabel(host.path_b_state);
        const sell = sellLabel(host.sell_state);
        const models = host.certified_catalog_ids ?? [];
        return (
          <div key={host.id} className="hm-chips" aria-label={`status ${host.serial}`}>
            <span className={host.enrolled ? "hm-chip hm-pass" : "hm-chip hm-hold"}>
              {host.enrolled ? "enrolled" : "not enrolled"}
            </span>
            <span className={online ? "hm-chip hm-pass" : "hm-chip hm-hold"}>
              {online ? "online" : "offline"}
            </span>
            <span className={certified === "certified" ? "hm-chip hm-pass" : "hm-chip hm-hold"}>
              {certified}
            </span>
            <span className={sell === "selling" ? "hm-chip hm-pass" : "hm-chip hm-hold"}>
              {sell}
            </span>
            {models.map((id) => (
              <span key={id} className="hm-chip hm-pass">
                {names.get(id) ?? id} Certified
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function UptimeHeartbeat({ hosts }: { hosts: HostStatus[] }) {
  const { reader } = useBrand();
  const host = hosts[0];
  if (!host) return <p className="hm-muted text-sm">No heartbeat yet.</p>;
  return (
    <p className="hm-mono text-sm">
      {reader === "ai" ? "last_heartbeat_at" : "Last heartbeat"}:{" "}
      {host.last_heartbeat_at ?? "—"}
      {host.last_uptime_s != null ? ` · ${host.last_uptime_s}s` : ""}
    </p>
  );
}

export function ActiveTicket({
  hosts,
  leases,
}: {
  hosts: HostStatus[];
  leases: HypermeshLease[];
}) {
  const fromHost = hosts.find((host) => host.ticket_id)?.ticket_id;
  const fromLease = leases.find(
    (lease) => lease.status === "active" || lease.status === "starting"
  );
  const ticketId = fromHost ?? fromLease?.id ?? null;
  if (!ticketId) {
    return <p className="hm-muted text-sm">No active ticket.</p>;
  }
  return (
    <p>
      Ticket <CopyId value={ticketId} label="ticket id" />
    </p>
  );
}

export function EarningsCard({
  payouts,
  payoutsMissing,
  leases,
}: {
  payouts: PayoutDue[];
  payoutsMissing: boolean;
  leases: HypermeshLease[];
}) {
  const pendingApi = payouts.filter((row) => (row.status ?? "pending") === "pending");
  const settledApi = payouts.filter((row) => row.status === "settled");
  const pendingNet = sumNet(pendingApi);
  const settledNet = sumNet(settledApi);

  return (
    <div>
      <p className="hm-muted mb-2 text-sm">{TAKE_COPY}</p>
      {payoutsMissing && (
        <p className="hm-muted mb-2 text-xs">
          Payout list is not on this plane yet. {leases.length} lease
          {leases.length === 1 ? "" : "s"} visible. Pending and settled net bind
          when the API returns net_cents.
        </p>
      )}
      {!payoutsMissing && payouts.length > 0 && (
        <div className="mb-2">
          <p className="hm-muted mb-2 text-xs">Owed. Not sent.</p>
          <table>
            <thead>
              <tr>
                <th>Lease</th>
                <th>Status</th>
                <th>Net</th>
              </tr>
            </thead>
            <tbody>
              {payouts.map((row) => (
                <tr key={row.lease_id}>
                  <td className="hm-mono text-xs">{row.lease_id}</td>
                  <td>{row.status ?? "pending"}</td>
                  <td>
                    <PriceLabel cents={row.net_cents} unit="total" empty="—" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p>
        Pending net:{" "}
        <PriceLabel
          cents={payouts.length ? pendingNet : null}
          unit="total"
          empty="—"
        />
      </p>
      <p>
        Settled net:{" "}
        <PriceLabel
          cents={payouts.length ? settledNet : null}
          unit="total"
          empty="—"
        />
      </p>
    </div>
  );
}

function sumNet(rows: PayoutDue[]): number | null {
  if (rows.length === 0) return null;
  if (rows.every((row) => row.net_cents == null)) return null;
  return rows.reduce((sum, row) => sum + (row.net_cents ?? 0), 0);
}

export function OwnerConsoleHint() {
  return (
    <p className="hm-muted text-sm">
      Disk and image stay on the owner console on the box. This portal does not
      mount local disk.
    </p>
  );
}

export function SellPauseToggle({
  hosts,
  allowed,
  pending,
  onPause,
}: {
  hosts: HostStatus[];
  allowed: boolean;
  pending: boolean;
  onPause: (deviceId: string) => void;
}) {
  if (!allowed) return null;
  const target = hosts[0];
  if (!target) return null;
  return (
    <button
      type="button"
      className="hm-btn"
      disabled={pending || target.sell_state === "paused"}
      onClick={() => onPause(target.id)}
    >
      {target.sell_state === "paused" ? "Sell paused" : "Pause selling"}
    </button>
  );
}
