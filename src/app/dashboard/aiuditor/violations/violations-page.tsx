"use client";

import { useState } from "react";

import { useEvaluateContract } from "@/hooks/use-aiuditor-contracts";
import {
  useAiuditorViolations,
  useFileViolation,
} from "@/hooks/use-aiuditor-violations";
import { useAiuditorReadAccess, aiuditorReadState } from "../read-state";

export function AiuditorViolationsPage() {
  const access = useAiuditorReadAccess();
  const { allowed } = access;
  const violations = useAiuditorViolations(allowed);
  const file = useFileViolation();
  const evaluate = useEvaluateContract();
  const rows = violations.data ?? [];
  const [contractId, setContractId] = useState("");
  const [kind, setKind] = useState<"term" | "cert_fail" | "policy_deny" | "abuse">(
    "abuse"
  );
  const [action, setAction] = useState<"suspend" | "stop" | "refund">("stop");
  const [reason, setReason] = useState("");

  const readState = aiuditorReadState(access, violations, "Violations");
  if (readState) return <div className="space-y-6"><h1>Violations</h1>{readState}</div>;

  return (
    <div className="space-y-6">
      <header>
        <h1>Violations</h1>
        <p className="hm-muted mt-1 text-sm">
          Dispute reads cert plus lease audit. Not an on-chain court. No prompt
          bodies.
        </p>
      </header>
      {!allowed ? (
        <p className="hm-muted text-sm">Violations need an AIuditor grant.</p>
      ) : (
        <>
          <section className="hm-panel" aria-labelledby="hm-aiuditor-violation-file">
            <h2 id="hm-aiuditor-violation-file">File or evaluate</h2>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="hm-aiuditor-violation-contract">Contract</label>
                <input
                  id="hm-aiuditor-violation-contract"
                  value={contractId}
                  onChange={(e) => setContractId(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="hm-aiuditor-violation-kind">Kind</label>
                <select
                  id="hm-aiuditor-violation-kind"
                  value={kind}
                  onChange={(e) =>
                    setKind(
                      e.target.value as
                        | "term"
                        | "cert_fail"
                        | "policy_deny"
                        | "abuse"
                    )
                  }
                >
                  <option value="term">term</option>
                  <option value="cert_fail">cert_fail</option>
                  <option value="policy_deny">policy_deny</option>
                  <option value="abuse">abuse</option>
                </select>
              </div>
              <div>
                <label htmlFor="hm-aiuditor-violation-action">Action</label>
                <select
                  id="hm-aiuditor-violation-action"
                  value={action}
                  onChange={(e) =>
                    setAction(e.target.value as "suspend" | "stop" | "refund")
                  }
                >
                  <option value="suspend">suspend</option>
                  <option value="stop">stop</option>
                  <option value="refund">refund</option>
                </select>
              </div>
              <div>
                <label htmlFor="hm-aiuditor-violation-reason">Reason</label>
                <input
                  id="hm-aiuditor-violation-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="hm-btn"
                disabled={file.isPending || !contractId.trim()}
                onClick={() =>
                  file.mutate({
                    contractId: contractId.trim(),
                    kind,
                    action,
                    reason: reason.trim() || undefined,
                  })
                }
              >
                File violation
              </button>
              <button
                type="button"
                className="hm-btn"
                disabled={evaluate.isPending || !contractId.trim()}
                onClick={() => evaluate.mutate(contractId.trim())}
              >
                Evaluate
              </button>
            </div>
          </section>
          <section className="hm-panel" aria-labelledby="hm-aiuditor-violation-list">
            <h2 id="hm-aiuditor-violation-list">Filed</h2>
            {violations.isLoading ? (
              <p className="hm-muted text-sm">Loading violations</p>
            ) : rows.length === 0 ? (
              <p className="hm-muted text-sm">No violations.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Contract</th>
                    <th>Kind</th>
                    <th>Action</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="hm-mono text-xs">{row.contract_id}</td>
                      <td>{row.kind}</td>
                      <td>{row.action}</td>
                      <td>{row.reason ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  );
}
