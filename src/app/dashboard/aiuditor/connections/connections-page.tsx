"use client";

import { useState } from "react";

import {
  useAiuditorConnections,
  useAssignConnection,
  useCreateConnection,
  useMintConnectionTicket,
} from "@/hooks/use-aiuditor-connections";
import { useAiuditorReadAccess, aiuditorReadState } from "../read-state";

export function AiuditorConnectionsPage() {
  const access = useAiuditorReadAccess();
  const { allowed } = access;
  const connections = useAiuditorConnections(allowed);
  const create = useCreateConnection();
  const assign = useAssignConnection();
  const mint = useMintConnectionTicket();
  const rows = connections.data ?? [];
  const [kind, setKind] = useState<"host" | "provider">("host");
  const [purpose, setPurpose] = useState<"lease" | "auditor">("lease");
  const [pin, setPin] = useState("");
  const [credential, setCredential] = useState("");
  const [leaseId, setLeaseId] = useState("");

  const readState = aiuditorReadState(access, connections, "Connections");
  if (readState) return <div className="space-y-6"><h1>Connections</h1>{readState}</div>;

  return (
    <div className="space-y-6">
      <header>
        <h1>Connections</h1>
        <p className="hm-muted mt-1 text-sm">
          Host device or provider HTTPS. Hash only. Device secret stays on
          Hypermesh. No prompt bodies.
        </p>
      </header>
      {!allowed ? (
        <p className="hm-muted text-sm">Connections need an AIuditor grant.</p>
      ) : (
        <>
          <section className="hm-panel" aria-labelledby="hm-aiuditor-connection-add">
            <h2 id="hm-aiuditor-connection-add">Add connection</h2>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="hm-aiuditor-connection-kind">Kind</label>
                <select
                  id="hm-aiuditor-connection-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as "host" | "provider")}
                >
                  <option value="host">host</option>
                  <option value="provider">provider</option>
                </select>
              </div>
              <div>
                <label htmlFor="hm-aiuditor-connection-purpose">Purpose</label>
                <select
                  id="hm-aiuditor-connection-purpose"
                  value={purpose}
                  onChange={(e) =>
                    setPurpose(e.target.value as "lease" | "auditor")
                  }
                >
                  <option value="lease">lease</option>
                  <option value="auditor">auditor</option>
                </select>
              </div>
              <div>
                <label htmlFor="hm-aiuditor-connection-pin">
                  {kind === "host" ? "Device id" : "Endpoint"}
                </label>
                <input
                  id="hm-aiuditor-connection-pin"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                />
              </div>
              {kind === "provider" ? (
                <div>
                  <label htmlFor="hm-aiuditor-connection-credential">
                    Credential
                  </label>
                  <input
                    id="hm-aiuditor-connection-credential"
                    type="password"
                    autoComplete="off"
                    value={credential}
                    onChange={(e) => setCredential(e.target.value)}
                  />
                </div>
              ) : null}
              <button
                type="button"
                className="hm-btn"
                disabled={create.isPending || !pin.trim()}
                onClick={() => {
                  create.mutate({
                    kind,
                    purpose,
                    ...(kind === "host"
                      ? { device_id: pin.trim() }
                      : {
                          endpoint: pin.trim(),
                          ...(credential.trim()
                            ? { credential: credential.trim() }
                            : {}),
                        }),
                  });
                  setCredential("");
                }}
              >
                Add connection
              </button>
            </div>
            <div className="mt-3">
              <label htmlFor="hm-aiuditor-connection-lease">Lease id</label>
              <input
                id="hm-aiuditor-connection-lease"
                value={leaseId}
                onChange={(e) => setLeaseId(e.target.value)}
              />
            </div>
            {mint.data ? (
              <p className="hm-muted mt-2 text-sm">
                IR grant {mint.data.purpose} · {mint.data.lease_id}
              </p>
            ) : null}
          </section>
          <section className="hm-panel" aria-labelledby="hm-aiuditor-connection-list">
            <h2 id="hm-aiuditor-connection-list">Registry</h2>
            {connections.isLoading ? (
              <p className="hm-muted text-sm">Loading connections</p>
            ) : rows.length === 0 ? (
              <p className="hm-muted text-sm">No connections.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Kind</th>
                    <th>Purpose</th>
                    <th>Pin</th>
                    <th>Status</th>
                    <th>Lease</th>
                    <th>Use</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.kind}</td>
                      <td>{row.purpose}</td>
                      <td className="hm-mono text-xs">
                        {row.device_id ?? row.endpoint ?? "—"}
                      </td>
                      <td>{row.status}</td>
                      <td className="hm-mono text-xs">{row.lease_id ?? "—"}</td>
                      <td>
                        {row.kind === "host" &&
                        row.purpose === "lease" &&
                        !row.lease_id ? (
                          <button
                            type="button"
                            className="hm-btn"
                            disabled={assign.isPending || !leaseId.trim()}
                            onClick={() =>
                              assign.mutate({
                                connectionId: row.id,
                                leaseId: leaseId.trim(),
                              })
                            }
                          >
                            Assign lease
                          </button>
                        ) : row.kind === "host" &&
                          row.purpose === "auditor" &&
                          !row.lease_id ? (
                          <button
                            type="button"
                            className="hm-btn"
                            disabled={mint.isPending}
                            onClick={() => mint.mutate(row.id)}
                          >
                            Mint IR
                          </button>
                        ) : row.lease_id ? (
                          "bound"
                        ) : row.kind === "provider" ? (
                          "classify hop"
                        ) : null}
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
