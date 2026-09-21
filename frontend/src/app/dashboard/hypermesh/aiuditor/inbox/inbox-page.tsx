"use client";

import {
  useAiuditorApprovals,
  useResolveApproval,
} from "@/hooks/use-aiuditor-approvals";
import { usePortalControls } from "@/hooks/use-portal-controls";

export function AiuditorInboxPage() {
  const { data: controls } = usePortalControls();
  const allowed = Boolean(
    controls?.org_admin || controls?.can_use_ir_door || controls?.can_export_ir_receipts
  );
  const inbox = useAiuditorApprovals(allowed);
  const resolve = useResolveApproval();
  const rows = inbox.data ?? [];

  return (
    <div className="space-y-6">
      <header>
        <h1>Inbox</h1>
        <p className="hm-muted mt-1 text-sm">
          Held AI-use asks. Named human resolve. No prompt bodies. Not the
          site inbox.
        </p>
      </header>
      {!allowed ? (
        <p className="hm-muted text-sm">Approval inbox needs an AIuditor grant.</p>
      ) : inbox.isLoading ? (
        <p className="hm-muted text-sm">Loading inbox</p>
      ) : rows.length === 0 ? (
        <p className="hm-muted text-sm">No held asks.</p>
      ) : (
        <section className="hm-panel" aria-labelledby="hm-aiuditor-inbox">
          <h2 id="hm-aiuditor-inbox">Held</h2>
          <table>
            <thead>
              <tr>
                <th>Who</th>
                <th>Why</th>
                <th>Class</th>
                <th>Resolve</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.who}</td>
                  <td>{row.why}</td>
                  <td>{row.prompt_class ?? "—"}</td>
                  <td className="space-x-2">
                    <button
                      type="button"
                      className="hm-btn"
                      disabled={resolve.isPending}
                      onClick={() =>
                        resolve.mutate({
                          approvalId: row.id,
                          decision: "allow_once",
                        })
                      }
                    >
                      Allow once
                    </button>
                    <button
                      type="button"
                      className="hm-btn"
                      disabled={resolve.isPending}
                      onClick={() =>
                        resolve.mutate({
                          approvalId: row.id,
                          decision: "allow_session",
                        })
                      }
                    >
                      Allow session
                    </button>
                    <button
                      type="button"
                      className="hm-btn"
                      disabled={resolve.isPending}
                      onClick={() =>
                        resolve.mutate({
                          approvalId: row.id,
                          decision: "deny",
                        })
                      }
                    >
                      Deny
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
