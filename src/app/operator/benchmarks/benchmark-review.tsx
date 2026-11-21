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
type NativeSample = {
  captured_at: string; average_ns: number; elapsed_ms: number;
  depth_tokens: number; generated_tokens: number; device: string;
};
type Run = {
  run_id: string; device_id: string; state: "planned" | "passed" | "failed";
  expires_at: string; measurement_expires_at?: string | null; automatic: boolean;
  decision: "pending" | "published" | "rejected";
  manifest_sha256: string; evidence_sha256: string | null;
  manifest: { host_name?: string; class_id: string; catalog_id: string; quant: string | null;
    source_ref: string; file_hash: string; image_digest: string | null; context_tokens: number; measurement_protocol?: string; runtime_sha256?: string };
  evidence: null | { samples: Sample[]; failure_code: string; software: Record<string, string> }
    | { native: { samples: NativeSample[]; cleanup_complete: boolean } };
};
const root = "/api/v1/hypermesh/host-qualification/runs";

export function BenchmarkReview() {
  const { tenantId } = useTenant();
  const enabled = useEdgeQueryEnabled();
  // Remount on tenant changes so a previous network's selection cannot be submitted.
  return <ReviewQueue key={tenantId} tenantId={tenantId} enabled={enabled} />;
}

function planExpired(run: Run) {
  return run.state === "planned" && Date.parse(run.expires_at) <= Date.now();
}

function measurementsExpired(run: Run) {
  return run.decision === "pending" && run.state === "passed" &&
    Boolean(run.measurement_expires_at && Date.parse(run.measurement_expires_at) < Date.now());
}

type ReviewAction = "publish" | "reject" | "retry";

export function ReviewQueue({ tenantId, enabled }: { tenantId: string | null; enabled: boolean }) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState<ReviewAction | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<{text: string; error?: boolean} | null>(null);
  const queue = useQuery({
    queryKey: ["qualification-review", tenantId, cursor], enabled: enabled && Boolean(tenantId),
    queryFn: () => hypermeshFetch<{ runs: Run[]; next_cursor: string | null }>(root + (cursor ? `?before=${encodeURIComponent(cursor)}` : "")),
    refetchInterval: 30_000,
  });
  const selected = queue.data?.runs.find(run => run.run_id === selectedId) ?? null;
  async function refresh() {
    setRefreshing(true); setMessage(null);
    try {
      const result = await queue.refetch({ throwOnError: true });
      const current = result.data?.runs.find(run => run.run_id === selected?.run_id);
      if (selected && (!current || current.manifest_sha256 !== selected.manifest_sha256 ||
          current.evidence_sha256 !== selected.evidence_sha256 || current.decision !== selected.decision)) {
        setReviewed(false);
      }
      setSelectedId(current?.run_id ?? null);
      setMessage({text: "Benchmark list refreshed."});
    } catch {
      setMessage({text: "Could not refresh benchmarks. Try again.", error: true});
    } finally {
      setRefreshing(false);
    }
  }
  async function decide(action: ReviewAction) {
    if (!selected || busy || refreshing || (action !== "retry" && !selected.evidence_sha256) || (action === "reject" && !reviewed)) return;
    if (getEdgeAuthSnapshot().tenantId !== tenantId) {
      setMessage({text: "Network changed. Select the benchmark again after reconnecting.", error: true}); return;
    }
    setBusy(action); setMessage(null);
    try {
      const result = await hypermeshFetch<{run_id?: string; published?: boolean}>(`${root}/${selected.run_id}/${action}`, {
        method: "POST", body: JSON.stringify(action === "retry" ? {manifest_sha256: selected.manifest_sha256} : { manifest_sha256: selected.manifest_sha256, evidence_sha256: selected.evidence_sha256 }),
      });
      if (action === "publish") {
        if (result?.run_id !== selected.run_id || result.published !== true) {
          throw new Error("Publication response did not confirm this run. Refresh benchmarks and check its status.");
        }
        const refreshed = await queue.refetch();
        const confirmed = refreshed.data?.runs.find(run => run.run_id === selected.run_id);
        if (refreshed.isError || confirmed?.decision !== "published") {
          throw new Error("Publication was acknowledged but the network has not confirmed it for this run. Refresh benchmarks and check its status.");
        }
      }
      setSelectedId(null); setReviewed(false);
      setMessage({text: action === "retry" ? `New measurement attempt authorized${result?.run_id ? ` (${result.run_id})` : ""}. Continue qualification on the host.` : action === "publish" ? "Reference benchmark published and host intake approved." : "Benchmark rejected."});
      if (action !== "publish") await queue.refetch();
    } catch (error) { setMessage({text: error instanceof Error ? error.message : "Review could not be saved. Refresh the queue and retry.", error: true}); }
    finally { setBusy(null); }
  }
  return <section className="space-y-4">
    <h1 className="text-xl font-semibold">Reference benchmarks</h1>
    <Link className="underline" href="/operator/hosts">View host certification status and next steps</Link>
    <p>New hardware classes submit measurements here. Review the model, runtime and all samples before approving the first reference. Approval also accepts this host’s hardware intake. The installer then completes certification and paused activation; approval does not enable selling.</p>
    <p>Only the latest failed attempt per host is listed. Earlier attempt evidence is retained.</p>
    <Button disabled={Boolean(busy) || refreshing || !enabled} onClick={() => void refresh()}>{refreshing ? "Refreshing benchmarks…" : "Refresh benchmarks"}</Button>
    {queue.isLoading && <p role="status">Loading benchmarks…</p>}
    {queue.isError && <p role="alert">Could not load benchmarks. Check your network-admin access and refresh.</p>}

    {queue.data?.runs.length === 0 && <p>No qualification runs in this network.</p>}
    <ul className="space-y-2">{queue.data?.runs.map(run => <li key={run.run_id}>
      <Button variant="outline" disabled={Boolean(busy) || refreshing} onClick={() => {setSelectedId(run.run_id); setReviewed(false); setMessage(null);}}>
        {run.manifest.class_id} · {run.manifest.catalog_id} · {run.decision === "pending" ? run.state === "passed" ? measurementsExpired(run) ? "Measurements expired" : "Awaiting review" : planExpired(run) ? "Plan expired" : run.state : run.decision}
      </Button><p className="text-sm">Host {run.manifest.host_name ?? run.device_id}</p>
    </li>)}</ul>
    {queue.data?.next_cursor && <Button disabled={Boolean(busy) || refreshing} onClick={() => {setCursor(queue.data!.next_cursor); setSelectedId(null);}}>More benchmarks</Button>}
    {cursor && <Button disabled={Boolean(busy) || refreshing} onClick={() => {setCursor(null); setSelectedId(null);}}>First page</Button>}
    {message && !selected && <p role={message.error ? "alert" : "status"}>{message.text}</p>}
    {selected && <article className="space-y-3 rounded border p-4">
      <h2 className="text-lg font-semibold">Review {selected.manifest.catalog_id}</h2>
      <dl className="break-all">
        <dt>Run</dt><dd>{selected.run_id}</dd>
        <dt>Measurement status</dt><dd>{selected.state === "planned" ? planExpired(selected) ? "Plan expired" : "Awaiting host measurements" : selected.state === "passed" ? "Measurements passed" : "Measurements failed"}</dd>
        <dt>Class / quantization / context</dt><dd>{selected.manifest.class_id} / {selected.manifest.quant ?? "Unspecified"} / {selected.manifest.context_tokens} tokens</dd>
        <dt>Model source</dt><dd>{selected.manifest.source_ref}</dd>
        <dt>Model SHA-256</dt><dd>{selected.manifest.file_hash}</dd>
        <dt>Runtime</dt><dd>{selected.manifest.measurement_protocol ?? selected.manifest.image_digest}</dd>
        {selected.manifest.runtime_sha256 && <><dt>Runtime SHA-256</dt><dd>{selected.manifest.runtime_sha256}</dd></>}
      </dl>
      {measurementsExpired(selected) && <p>These measurements are outside the publication window. {selected.manifest.measurement_protocol ? " Start a fresh first-reference plan on the host." : " Authorize a fresh attempt if the reference has not been published."}</p>}
      {!selected.manifest.measurement_protocol && (measurementsExpired(selected) || selected.state === "failed" || planExpired(selected)) && <Button disabled={Boolean(busy) || refreshing} onClick={() => void decide("retry")}>{busy === "retry" ? "Authorizing…" : "Authorize a new measurement attempt"}</Button>}
      {selected.evidence ? <>
        {"native" in selected.evidence ? <div className="overflow-x-auto"><table>
          <caption>Independent native measurement samples</caption>
          <thead><tr><th>Sample</th><th>Device</th><th>Decode tokens/s</th><th>Context tokens</th><th>Sample ms</th></tr></thead>
          <tbody>{selected.evidence.native.samples.map((sample, index) => <tr key={sample.captured_at}>
            <td>{index + 1}</td><td>{sample.device}</td><td>{(sample.generated_tokens * 1e9 / sample.average_ns).toFixed(2)}</td>
            <td>{sample.depth_tokens + sample.generated_tokens}</td><td>{sample.elapsed_ms}</td>
          </tr>)}</tbody></table></div> : <>
        <p>Failure: {selected.evidence.failure_code || "None recorded"}</p>
        <div className="overflow-x-auto"><table><caption>Independent measurement samples</caption><thead><tr><th>Sample</th><th>Decode tokens/s</th><th>Temperature °C</th><th>Sample ms</th><th>Context test ms</th><th>Cleanup / tunnel</th></tr></thead>
        <tbody>{selected.evidence.samples.map((sample, index) => <tr key={sample.measurement_id}>
          <td title={sample.measurement_id}>{index + 1}</td><td>{sample.tokens_per_second}</td><td>{sample.thermal_c ?? "Unavailable"}</td><td>{sample.sample_ms}</td><td>{sample.context_elapsed_ms}</td><td>{sample.cleanup_complete ? "Clean" : "Incomplete"} / {sample.tunnel_verified ? "Verified" : "Unverified"}</td>
        </tr>)}</tbody></table></div></>}
        <details><summary>Complete recorded evidence</summary><pre className="overflow-x-auto">{JSON.stringify(selected, null, 2)}</pre></details>
        {selected.decision === "pending" && <>
          <label className="block"><input type="checkbox" checked={reviewed} disabled={Boolean(busy) || refreshing} onChange={event => setReviewed(event.target.checked)} /> Confirm rejection of these measurements.</label>
          <Button disabled={Boolean(busy) || refreshing || selected.state !== "passed"} onClick={() => void decide("publish")}>{busy === "publish" ? "Publishing…" : measurementsExpired(selected) ? "Check for prior publication" : "Approve reference benchmark"}</Button>{" "}
          <Button variant="outline" disabled={!reviewed || Boolean(busy) || refreshing} onClick={() => void decide("reject")}>{busy === "reject" ? "Rejecting…" : "Reject benchmark"}</Button>
        </>}
      </> : <p>The host has not submitted measurements yet.</p>}
      {message && <p role={message.error ? "alert" : "status"}>{message.text}</p>}
    </article>}
  </section>;
}
