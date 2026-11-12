"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { useAiuditorContracts, useEvaluateContract } from "@/hooks/use-aiuditor-contracts";
import {
  useAiuditorViolations,
  useFileViolation,
} from "@/hooks/use-aiuditor-violations";
import { useAiuditorReadAccess, aiuditorReadState } from "../read-state";

export function AiuditorViolationsPage() {
  const access = useAiuditorReadAccess();
  const { allowed } = access;
  const violations = useAiuditorViolations(allowed);
  const contracts = useAiuditorContracts(allowed);
  const file = useFileViolation();
  const evaluate = useEvaluateContract();
  const rows = violations.data ?? [];
  const requestedId = useSearchParams().get("contract") ?? "";
  const [selection, setSelection] = useState({ source: requestedId, id: requestedId });
  const contractId = selection.source === requestedId ? selection.id : requestedId;
  const selected = contracts.data?.find(row => row.id === contractId);
  const contractRows = contracts.isError ? [] : contracts.data ?? [];
  const [kind, setKind] = useState<"term" | "cert_fail" | "policy_deny" | "abuse">(
    "abuse"
  );
  const [action, setAction] = useState<"suspend" | "stop" | "refund">("stop");
  const [reason, setReason] = useState("");

  const readState = aiuditorReadState(access, violations, "Violations") ?? aiuditorReadState(access, contracts, "Contracts");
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
            {contractId && !selected && <p role="alert">Contract unavailable. Choose an accessible contract.</p>}
            {selected && <Link href={`/dashboard/aiuditor/contracts?contract=${encodeURIComponent(selected.id)}`}>View selected contract context</Link>}
            {file.isError && <p role="alert">The violation could not be filed. Check the selected contract and try again.</p>}
            {evaluate.isError && <p role="alert">The contract could not be evaluated. Try again.</p>}
            {file.isSuccess && <p role="status">Violation filed.</p>}
            {evaluate.isSuccess && <p role="status">Evaluation completed.</p>}
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="hm-aiuditor-violation-contract">Contract</label>
                <select
                  id="hm-aiuditor-violation-contract"
                  value={selected ? contractId : ""}
                  onChange={event => setSelection({ source: requestedId, id: event.target.value })}
                >
                  <option value="">Choose an accessible contract</option>
                  {contractRows.map(row => <option key={row.id} value={row.id}>{row.parties.map(party => `${party.role}: ${party.subject}`).join(" · ")} · {row.id}</option>)}
                </select>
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
                disabled={file.isPending || !selected}
                onClick={() =>
                  selected && file.mutate({
                    contractId: selected.id,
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
                disabled={evaluate.isPending || !selected}
                onClick={() => selected && evaluate.mutate(selected.id)}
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
                      <td className="hm-mono text-xs">{contractRows.some(contract => contract.id === row.contract_id) ? <Link href={`/dashboard/aiuditor/contracts?contract=${encodeURIComponent(row.contract_id)}`}>{contractRows.find(contract => contract.id === row.contract_id)!.parties.map(party => `${party.role}: ${party.subject}`).join(" · ")}</Link> : "Contract unavailable"}</td>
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
