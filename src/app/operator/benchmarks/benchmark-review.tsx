"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { hypermeshFetch } from "@/lib/portal-fetch";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { useEdgeQueryEnabled } from "@/hooks/use-query-enabled";
import { useTenant } from "@/lib/tenant-context";

type Sample = {
  measurement_id: string; tokens_per_second: number; thermal_c: number | null;
  sample_ms: number; context_tokens: number; prompt_tokens: number;
  generated_tokens: number; context_elapsed_ms: number;
  cleanup_complete: boolean; tunnel_verified: boolean;
};
type Run = {
  run_id: string; device_id: string; state: "planned" | "passed" | "failed";
  expires_at: string; automatic: boolean;
  decision: "pending" | "published" | "rejected";
  manifest_sha256: string; evidence_sha256: string | null;
  manifest: { host_name?: string; class_id: string; catalog_id: string; quant: string | null;
    source_ref: string; file_hash: string; image_digest: string; context_tokens: number };
  evidence: null | { samples: Sample[]; failure_code: string; software: Record<string, string> };
};
const root = "/api/v1/hypermesh/host-qualification/runs";

export function BenchmarkReview() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  // Remount on tenant changes so a previous network's selection cannot be submitted.
  return <ReviewQueue key={tenantId} tenantId={tenantId} enabled={enabled} />;
}

export function ReviewQueue({ tenantId, enabled }: { tenantId: string | null; enabled: boolean }) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Run | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const queue = useQuery({
    queryKey: ["qualification-review", tenantId, cursor], enabled: enabled && Boolean(tenantId),
    queryFn: () => hypermeshFetch<{ runs: Run[]; next_cursor: string | null }>(root + (cursor ? `?before=${encodeURIComponent(cursor)}` : "")),
    refetchInterval: 30_000,
  });
  async function decide(action: "publish" | "reject" | "retry") {
    if (!selected || busy || (action !== "retry" && (!selected.evidence_sha256 || !reviewed))) return;
    if (getEdgeAuthSnapshot().tenantId !== tenantId) {
      setMessage("Network changed. Select the benchmark again after reconnecting."); return;
    }
    setBusy(true); setMessage(null);
    try {
      await hypermeshFetch(`${root}/${selected.run_id}/${action}`, {
        method: "POST", body: JSON.stringify(action === "retry" ? {manifest_sha256: selected.manifest_sha256} : { manifest_sha256: selected.manifest_sha256, evidence_sha256: selected.evidence_sha256 }),
      });
      setSelected(null); setReviewed(false);
      setMessage(action === "retry" ? "New attempt authorized. The host can rerun its installer; previous evidence is retained." : action === "publish" ? "Reference benchmark published and host intake approved. No further admin approval is needed." : "Benchmark rejected. Evidence is retained; no reference was published.");
      await queue.refetch();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Review could not be saved. Refresh the queue and retry."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4">
    <h1 className="text-xl font-semibold">Reference benchmarks</h1>
    <Link className="underline" href="/operator/hosts">View host certification status and next steps</Link>
    <p>New hardware classes submit measurements here. Review the model, runtime and all samples before approving the first reference. Approval also accepts this host’s hardware intake. The installer then completes certification and paused activation; approval does not enable selling.</p>
    <p>Only the latest failed attempt per host is listed. Earlier attempt evidence is retained.</p>
    <Button disabled={busy} onClick={() => void queue.refetch()}>Refresh benchmarks</Button>
    {queue.isLoading && <p role="status">Loading benchmarks…</p>}
    {queue.isError && <p role="alert">Could not load benchmarks. Check your network-admin access and refresh.</p>}
    {message && <p role="status">{message}</p>}
    {queue.data?.runs.length === 0 && <p>No qualification runs in this network.</p>}
    <ul className="space-y-2">{queue.data?.runs.map(run => <li key={run.run_id}>
      <Button variant="outline" disabled={busy} onClick={() => {setSelected(run); setReviewed(false); setMessage(null);}}>
        {run.manifest.class_id} · {run.manifest.catalog_id} · {run.decision === "pending" ? run.state === "passed" ? "Awaiting review" : run.state : run.decision}
      </Button><p className="text-sm">Host {run.manifest.host_name ?? run.device_id}</p>
    </li>)}</ul>
    {queue.data?.next_cursor && <Button disabled={busy} onClick={() => {setCursor(queue.data!.next_cursor); setSelected(null);}}>More benchmarks</Button>}
    {cursor && <Button disabled={busy} onClick={() => {setCursor(null); setSelected(null);}}>First page</Button>}
    {selected && <article className="space-y-3 rounded border p-4">
      <h2 className="text-lg font-semibold">Review {selected.manifest.catalog_id}</h2>
      <dl className="break-all">
        <dt>Run</dt><dd>{selected.run_id}</dd>
        <dt>Class / quantization / context</dt><dd>{selected.manifest.class_id} / {selected.manifest.quant ?? "Unspecified"} / {selected.manifest.context_tokens} tokens</dd>
        <dt>Model source</dt><dd>{selected.manifest.source_ref}</dd>
        <dt>Model SHA-256</dt><dd>{selected.manifest.file_hash}</dd>
        <dt>Runtime</dt><dd>{selected.manifest.image_digest}</dd>
      </dl>
      {selected.automatic && (selected.state === "failed" || (selected.state === "planned" && Date.parse(selected.expires_at) <= Date.now())) && <Button disabled={busy} onClick={() => void decide("retry")}>Authorize a new measurement attempt</Button>}
      {selected.evidence ? <>
        <p>Failure: {selected.evidence.failure_code || "None recorded"}</p>
        <div className="overflow-x-auto"><table><caption>Independent measurement samples</caption><thead><tr><th>Sample</th><th>Decode tokens/s</th><th>Temperature °C</th><th>Sample ms</th><th>Context test ms</th><th>Cleanup / tunnel</th></tr></thead>
        <tbody>{selected.evidence.samples.map((sample, index) => <tr key={sample.measurement_id}>
          <td title={sample.measurement_id}>{index + 1}</td><td>{sample.tokens_per_second}</td><td>{sample.thermal_c ?? "Unavailable"}</td><td>{sample.sample_ms}</td><td>{sample.context_elapsed_ms}</td><td>{sample.cleanup_complete ? "Clean" : "Incomplete"} / {sample.tunnel_verified ? "Verified" : "Unverified"}</td>
        </tr>)}</tbody></table></div>
        <details><summary>Complete recorded evidence</summary><pre className="overflow-x-auto">{JSON.stringify(selected, null, 2)}</pre></details>
        {selected.decision === "pending" && <>
          <label className="block"><input type="checkbox" checked={reviewed} disabled={busy} onChange={event => setReviewed(event.target.checked)} /> I reviewed these exact model pins and measurement samples.</label>
          <Button disabled={!reviewed || busy || selected.state !== "passed"} onClick={() => void decide("publish")}>Approve reference benchmark</Button>{" "}
          <Button variant="outline" disabled={!reviewed || busy} onClick={() => void decide("reject")}>Reject benchmark</Button>
        </>}
      </> : <p>The host has not submitted measurements yet.</p>}
    </article>}
  </section>;
}
