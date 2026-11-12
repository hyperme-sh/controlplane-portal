"use client";

import { AccountingOverview } from "@/components/accounting-overview";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import {
  useAiuditorContracts,
  useCreateContract,
  useEvaluateContract,
  useSignContract,
} from "@/hooks/use-aiuditor-contracts";
import { useExportGrants } from "@/hooks/use-aiuditor-export";
import { useAiuditorReadAccess, aiuditorReadState } from "../read-state";

export function AiuditorContractsPage() {
  const access = useAiuditorReadAccess();
  const { allowed } = access;
  const contracts = useAiuditorContracts(allowed);
  const create = useCreateContract();
  const sign = useSignContract();
  const evaluate = useEvaluateContract();
  const exportGrants = useExportGrants();
  const rows = contracts.data ?? [];
  const selectedId = useSearchParams().get("contract");
  const selected = rows.find(row => row.id === selectedId);
  const [renter, setRenter] = useState("");
  const [host, setHost] = useState("");
  const [until, setUntil] = useState("");

  const readState = aiuditorReadState(access, contracts, "Contracts");
  if (readState) return <div className="space-y-6"><h1>Contracts</h1>{readState}</div>;

  return (
    <div className="space-y-6">
      <header>
        <h1>Contracts</h1>
        <p className="hm-muted mt-1 text-sm">
          Parties, meters and the accounting backend are supplied by the contract owner.
        </p>
      </header>
      <AccountingOverview />
      {selectedId && <section className="hm-panel" aria-label="Selected contract">
        <Link href="/dashboard/aiuditor/contracts">All contracts</Link>
        {selected ? <>
          <h2>Contract context</h2>
          <p>{selected.parties.map(party => `${party.role}: ${party.subject}`).join(" · ")}</p>
          <p>Status: {selected.status}</p><p>Until: {selected.until}</p>
          <p>Accounting: {selected.accounting_backend ?? "Legacy contract"}</p><p>Meters: {selected.meters.join(", ")}</p>
          <Link href={`/dashboard/aiuditor/violations?contract=${encodeURIComponent(selected.id)}`}>Review violations for this contract</Link>
        </> : <p>Contract unavailable.</p>}
      </section>}
      {!allowed ? (
        <p className="hm-muted text-sm">Contracts need an AIuditor grant.</p>
      ) : (
        <>
          <section className="hm-panel" aria-labelledby="hm-aiuditor-contract-add">
            <h2 id="hm-aiuditor-contract-add">Draft</h2>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="hm-aiuditor-contract-renter">Renter</label>
                <input
                  id="hm-aiuditor-contract-renter"
                  value={renter}
                  onChange={(e) => setRenter(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="hm-aiuditor-contract-host">Host</label>
                <input
                  id="hm-aiuditor-contract-host"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="hm-aiuditor-contract-until">Until</label>
                <input
                  id="hm-aiuditor-contract-until"
                  type="datetime-local"
                  value={until}
                  onChange={(e) => setUntil(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="hm-btn"
                disabled={create.isPending || !renter || !host || !until}
                onClick={() =>
                  create.mutate({
                    parties: [
                      { role: "renter", subject: renter.trim() },
                      { role: "host", subject: host.trim() },
                    ],
                    meters: ["wall_time", "capacity_block"],
                    until: new Date(until).toISOString(),
                  })
                }
              >
                Draft contract
              </button>
            </div>
          </section>
          <section className="hm-panel" aria-labelledby="hm-aiuditor-contract-list">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 id="hm-aiuditor-contract-list">Signed and draft</h2>
              <button
                type="button"
                className="hm-btn"
                disabled={exportGrants.isPending}
                onClick={() => exportGrants.mutate()}
              >
                Export JSON
              </button>
            </div>
            {contracts.isLoading ? (
              <p className="hm-muted text-sm">Loading contracts</p>
            ) : rows.length === 0 ? (
              <p className="hm-muted text-sm">No contracts.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Parties</th>
                    <th>Accounting</th>
                    <th>Until</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        {row.parties
                          .map((party) => `${party.role}:${party.subject}`)
                          .join(" · ")}
                      </td>
                      <td>{row.accounting_backend ?? "Legacy contract"}</td>
                      <td>{row.until}</td>
                      <td>{row.status}</td>
                      <td>
                        <Link className="block" href={`/dashboard/aiuditor/contracts?contract=${encodeURIComponent(row.id)}`}>View contract context</Link>
                        <Link className="block" href={`/dashboard/aiuditor/violations?contract=${encodeURIComponent(row.id)}`}>Review or file violation</Link>
                        {row.status === "draft" ? (
                          <button
                            type="button"
                            className="hm-btn"
                            disabled={sign.isPending}
                            onClick={() => sign.mutate(row.id)}
                          >
                            Sign
                          </button>
                        ) : row.status === "signed" ? (
                          <button
                            type="button"
                            className="hm-btn"
                            disabled={evaluate.isPending}
                            onClick={() => evaluate.mutate(row.id)}
                          >
                            Evaluate
                          </button>
                        ) : (
                          row.signed_by ?? "suspended"
                        )}
                      </td>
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
