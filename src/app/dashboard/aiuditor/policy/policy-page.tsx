"use client";

import { useState } from "react";

import {
  useAiuditorPolicies,
  useCreatePolicy,
  useDeletePolicy,
} from "@/hooks/use-aiuditor-policies";
import { useAiuditorReadAccess, aiuditorReadState } from "../read-state";

export function AiuditorPolicyPage() {
  const access = useAiuditorReadAccess();
  const { allowed } = access;
  const policies = useAiuditorPolicies(allowed);
  const create = useCreatePolicy();
  const remove = useDeletePolicy();
  const rows = policies.data ?? [];
  const [purpose, setPurpose] = useState("renter");
  const [disposition, setDisposition] = useState<"allow" | "hold" | "deny">("hold");
  const [promptClass, setPromptClass] = useState("");

  const readState = aiuditorReadState(access, policies, "Policy");
  if (readState) return <div className="space-y-6"><h1>Policy</h1>{readState}</div>;

  return (
    <div className="space-y-6">
      <header>
        <h1>Policy</h1>
        <p className="hm-muted mt-1 text-sm">
          Allow, hold, or deny by purpose and class. Default renter chat is
          unclassified until a rule opts that purpose in. Not the site inbox.
        </p>
      </header>
      {!allowed ? (
        <p className="hm-muted text-sm">Policy needs an AIuditor grant.</p>
      ) : (
        <>
          <section className="hm-panel" aria-labelledby="hm-aiuditor-policy-add">
            <h2 id="hm-aiuditor-policy-add">Add rule</h2>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="hm-aiuditor-policy-purpose">Purpose</label>
                <select
                  id="hm-aiuditor-policy-purpose"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                >
                  <option value="renter">renter</option>
                  <option value="ir">ir</option>
                  <option value="service">service</option>
                </select>
              </div>
              <div>
                <label htmlFor="hm-aiuditor-policy-class">Class</label>
                <input
                  id="hm-aiuditor-policy-class"
                  value={promptClass}
                  onChange={(e) => setPromptClass(e.target.value)}
                  placeholder="optional"
                />
              </div>
              <div>
                <label htmlFor="hm-aiuditor-policy-disposition">Disposition</label>
                <select
                  id="hm-aiuditor-policy-disposition"
                  value={disposition}
                  onChange={(e) =>
                    setDisposition(e.target.value as "allow" | "hold" | "deny")
                  }
                >
                  <option value="allow">allow</option>
                  <option value="hold">hold</option>
                  <option value="deny">deny</option>
                </select>
              </div>
              <button
                type="button"
                className="hm-btn"
                disabled={create.isPending}
                onClick={() =>
                  create.mutate({
                    purpose,
                    disposition,
                    ...(promptClass.trim()
                      ? { prompt_class: promptClass.trim() }
                      : {}),
                  })
                }
              >
                Add rule
              </button>
            </div>
          </section>
          <section className="hm-panel" aria-labelledby="hm-aiuditor-policy-list">
            <h2 id="hm-aiuditor-policy-list">Rules</h2>
            {policies.isLoading ? (
              <p className="hm-muted text-sm">Loading policy</p>
            ) : rows.length === 0 ? (
              <p className="hm-muted text-sm">No rules. Renter chat is not classified by policy.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Purpose</th>
                    <th>Class</th>
                    <th>Disposition</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.purpose}</td>
                      <td>{row.prompt_class ?? "—"}</td>
                      <td>{row.disposition}</td>
                      <td>
                        <button
                          type="button"
                          className="hm-btn"
                          disabled={remove.isPending}
                          onClick={() => remove.mutate(row.id)}
                        >
                          Remove
                        </button>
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
