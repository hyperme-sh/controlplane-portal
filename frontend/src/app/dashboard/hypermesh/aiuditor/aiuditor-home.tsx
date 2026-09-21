"use client";

import Link from "next/link";

import { useHypermeshLeases } from "@/hooks/use-hypermesh";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function AiuditorHome() {
  const { data: controls } = usePortalControls();
  const leases = useHypermeshLeases(
    Boolean(controls?.can_see_leases || controls?.org_admin)
  );
  const rows = leases.data ?? [];

  return (
    <div className="space-y-6">
      <header>
        <p className="hm-signal text-xs uppercase tracking-widest">AIuditor</p>
        <h1>AIuditor</h1>
        <p className="hm-muted mt-1 text-sm">
          Grant, audit, and IR. Hypermesh classes, hosts, checkout, and payout
          stay on Hypermesh. This catalog names those backends.
        </p>
      </header>
      <section className="hm-panel" aria-labelledby="hm-aiuditor-door">
        <h2 id="hm-aiuditor-door">AIuditor door</h2>
        <p className="hm-muted mb-2 text-sm">
          Completions stay on the door. This console exports receipts and IR
          keys. No prompt bodies.
        </p>
        <p>
          {controls?.can_export_ir_receipts ? (
            <Link href="/dashboard/hypermesh/aiuditor/receipts">
              Open IR receipts
            </Link>
          ) : (
            <span className="hm-muted text-sm">
              IR receipt export needs an export grant.
            </span>
          )}
          {" · "}
          {controls?.can_use_ir_door ? (
            <Link href="/dashboard/hypermesh/aiuditor/keys">Open IR keys</Link>
          ) : (
            <span className="hm-muted text-sm">IR keys need an IR grant.</span>
          )}
          {" · "}
          {controls?.can_invite_members || controls?.can_assign_group ? (
            <Link href="/dashboard/hypermesh/aiuditor/org">Open org</Link>
          ) : (
            <span className="hm-muted text-sm">
              Invite and assign need an org admin grant.
            </span>
          )}
          {" · "}
          {controls?.org_admin ||
          controls?.can_use_ir_door ||
          controls?.can_export_ir_receipts ? (
            <Link href="/dashboard/hypermesh/aiuditor/connections">
              Open connections
            </Link>
          ) : (
            <span className="hm-muted text-sm">
              Connections need an AIuditor grant.
            </span>
          )}
          {" · "}
          {controls?.org_admin ||
          controls?.can_use_ir_door ||
          controls?.can_export_ir_receipts ? (
            <Link href="/dashboard/hypermesh/aiuditor/inbox">Open inbox</Link>
          ) : (
            <span className="hm-muted text-sm">
              Approval inbox needs an AIuditor grant.
            </span>
          )}
          {" · "}
          {controls?.org_admin ||
          controls?.can_use_ir_door ||
          controls?.can_export_ir_receipts ? (
            <Link href="/dashboard/hypermesh/aiuditor/policy">Open policy</Link>
          ) : (
            <span className="hm-muted text-sm">
              Policy needs an AIuditor grant.
            </span>
          )}
          {" · "}
          {controls?.org_admin ||
          controls?.can_use_ir_door ||
          controls?.can_export_ir_receipts ? (
            <Link href="/dashboard/hypermesh/aiuditor/contracts">
              Open contracts
            </Link>
          ) : (
            <span className="hm-muted text-sm">
              Contracts need an AIuditor grant.
            </span>
          )}
          {" · "}
          {controls?.org_admin ||
          controls?.can_use_ir_door ||
          controls?.can_export_ir_receipts ? (
            <Link href="/dashboard/hypermesh/aiuditor/services">
              Open services
            </Link>
          ) : (
            <span className="hm-muted text-sm">
              Services need an AIuditor grant.
            </span>
          )}
          {" · "}
          {controls?.org_admin ||
          controls?.can_use_ir_door ||
          controls?.can_export_ir_receipts ? (
            <Link href="/dashboard/hypermesh/aiuditor/violations">
              Open violations
            </Link>
          ) : (
            <span className="hm-muted text-sm">
              Violations need an AIuditor grant.
            </span>
          )}
        </p>
      </section>
      <section className="hm-panel" aria-labelledby="hm-aiuditor-audit">
        <h2 id="hm-aiuditor-audit">Lease audit</h2>
        <p className="hm-muted mb-2 text-sm">
          Offered through ended. Status changes only.
        </p>
        {leases.isLoading ? (
          <p className="hm-muted text-sm">Loading leases</p>
        ) : rows.length === 0 ? (
          <p className="hm-muted text-sm">No leases to audit.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {rows.map((lease) => (
              <li key={lease.id}>
                <Link href={`/dashboard/hypermesh/renter/leases/${lease.id}`}>
                  {lease.catalog_id ?? lease.class_id} · {lease.status}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
