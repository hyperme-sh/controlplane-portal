"use client";

import { downloadJson } from "@/app/dashboard/aiuditor/export-json";
import { useIrReceipts } from "@/hooks/use-ir-receipts";
import { useAiuditorReadAccess, aiuditorReadState } from "../read-state";

export function AiuditorReceiptsPage() {
  const access = useAiuditorReadAccess(true);
  const { allowed } = access;
  const receipts = useIrReceipts(allowed);
  const rows = receipts.data ?? [];

  const readState = aiuditorReadState(access, receipts, "IR records");
  if (readState) return <div className="space-y-6"><h1>IR records</h1>{readState}</div>;

  return (
    <div className="space-y-6">
      <header>
        <h1>IR receipts</h1>
        <p className="hm-muted mt-1 text-sm">
          AIuditor door receipts. Decision and class only. No prompt bodies.
        </p>
      </header>
      {!allowed ? (
        <p className="hm-muted text-sm">IR receipt export needs an export grant.</p>
      ) : receipts.isLoading ? (
        <p className="hm-muted text-sm">Loading receipts</p>
      ) : receipts.isError ? (
        <p role="alert">IR receipts are unavailable. <button type="button" onClick={() => void receipts.refetch()}>Retry receipts</button></p>
      ) : rows.length === 0 ? (
        <p className="hm-muted text-sm">No IR receipts yet.</p>
      ) : (
        <section className="hm-panel">
          <div className="mb-3">
            <button
              type="button"
              className="hm-btn"
              onClick={() => downloadJson("aiuditor-ir-receipts.json", rows)}
            >
              Export JSON
            </button>
          </div>
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Who</th>
                <th>Class</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.receipt_id}>
                  <td className="hm-mono text-xs">{row.time}</td>
                  <td>{row.who}</td>
                  <td>{row.class}</td>
                  <td>{row.decision}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
