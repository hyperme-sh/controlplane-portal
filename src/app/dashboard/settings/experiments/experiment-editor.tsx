"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTenantSession } from "@/components/tenant-session-context";
import { useTenant } from "@/lib/tenant-context";
import { Button } from "@/components/ui/button";
import { configurationRequest, ConfigurationError, DraftValidationError, type Audience, type Experiment } from "@/lib/experiment-configuration";

export function ExperimentEditor() {
  const { tenantId } = useTenant();
  const { tokenKind, accessToken, switching, switchError } = useTenantSession();
  if (!tenantId || tokenKind !== "tenant_session" || !accessToken || switching || switchError)
    return <main><h1>Experiments</h1><p>Select a signed network session to manage experiments.</p></main>;
  return <Editor key={`${tenantId}:${accessToken}`} tenant={tenantId} token={accessToken} />;
}

function Editor({ tenant, token }: { tenant: string; token: string }) {
  const [audience, setAudience] = useState<Audience>("s3r.ch");
  const [experiments, setExperiments] = useState<Array<Experiment & { draftId: number }>>([]);
  const [sequence, setSequence] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  const nextId = useRef(0);
  useEffect(() => () => { request.current?.abort(); }, []);
  function select(value: Audience) {
    request.current?.abort(); request.current = null; setAudience(value); setExperiments([]); setSequence(null);
    setLoaded(false); setBusy(false); setMessage("");
  }
  async function run(save: boolean) {
    if (busy || (save && !loaded)) return;
    const active = new AbortController(); request.current?.abort(); request.current = active;
    setBusy(true); setMessage(""); if (!save) setLoaded(false);
    const timeout = setTimeout(() => active.abort(), 30000);
    try {
      const result = await configurationRequest({ tenant, token }, audience, active.signal,
        save ? { previous: sequence, experiments: experiments.map(({ draftId, ...policy }) => { void draftId; return policy; }) } : undefined);
      if (active.signal.aborted || request.current !== active) return;
      setExperiments((result?.experiments ?? []).map(row => ({ ...row, draftId: nextId.current++ }))); setSequence(result?.sequence ?? null); setLoaded(true);
      setMessage(save ? "Configuration saved." : result ? "Configuration loaded." : "No configuration yet. Add an experiment to begin.");
    } catch (error) {
      if (!active.signal.aborted && request.current === active) {
        if (!(error instanceof DraftValidationError)) setLoaded(false);
        setMessage(error instanceof ConfigurationError ? error.message : "Configuration could not be loaded or saved.");
      }
    } finally {
      clearTimeout(timeout);
      if (request.current === active) {
        setBusy(false);
        if (active.signal.aborted) { setLoaded(false); setMessage("Request ended. Reload before saving."); }
      }
    }
  }
  function change(index: number, values: Partial<Experiment>) {
    setExperiments(rows => rows.map((row, i) => i === index ? { ...row, ...values } : row));
  }
  return <main className="mx-auto max-w-4xl space-y-5">
    <Link href="/dashboard/settings">Settings</Link><h1 className="text-xl font-semibold">Experiments</h1>
    <p>Manage variants, conversion names and safety limits for this network. Saving policy does not publish it; delivery must be configured separately.</p>
    <label className="block">Application <select aria-label="Application" value={audience} onChange={e => select(e.target.value as Audience)}>
      <option>s3r.ch</option><option>hyperme.sh</option><option>portal</option>
    </select></label>
    <Button disabled={busy} onClick={() => void run(false)}>Reload configuration</Button>
    {message && <p role="status">{message}</p>}
    {loaded && <form className="space-y-5" onSubmit={e => { e.preventDefault(); void run(true); }}>
      <fieldset disabled={busy} className="space-y-5">
      {experiments.map((row, index) => <fieldset key={row.draftId} className="space-y-3 rounded border p-4">
        <legend>Experiment {index+1}</legend>
        <label className="block">Name <input aria-label={`Name ${index+1}`} maxLength={64} value={row.key} onChange={e => change(index, { key: e.target.value })} /></label>
        <label className="block">Control variant <input aria-label={`Control ${index+1}`} maxLength={64} value={row.control} onChange={e => change(index, { control: e.target.value })} /></label>
        <label className="block">Variants (comma separated) <input aria-label={`Variants ${index+1}`} value={row.variants.join(",")} maxLength={519} onChange={e => change(index, { variants: e.target.value.split(",").map(v => v.trim()) })} /></label>
        <label className="block">Weights (same order; sum to 1) <Weights value={row.weights} label={`Weights ${index+1}`} onChange={weights => change(index, { weights })} /></label>
        <label className="block">Conversion names (comma separated) <input aria-label={`Conversions ${index+1}`} value={row.metrics.join(",")} maxLength={1039} onChange={e => change(index, { metrics: e.target.value.split(",").map(v => v.trim()) })} /></label>
        <label className="block"><input type="checkbox" checked={row.disabled} onChange={e => change(index, { disabled: e.target.checked })} /> Disabled (serve control)</label>
        {row.guardrails.map((guard, g) => <fieldset key={g} className="flex flex-wrap gap-3"><legend>Safety limit {g+1}</legend>
          <label>Metric <select value={guard.metric} onChange={e => change(index, { guardrails: row.guardrails.map((v, i) => i === g ? { ...v, metric: e.target.value as typeof guard.metric } : v) })}>
            <option value="error_rate">Error rate</option><option value="latency_ms">Latency (ms)</option><option value="dependency_failure_rate">Dependency failure rate</option><option value="session_failure_rate">Session failure rate</option>
          </select></label>
          {([['maximum', 'Maximum'], ['minimum_samples', 'Minimum samples'], ['window_seconds', 'Window (seconds)']] as const).map(([key, title]) => <label key={key}>{title} <input type="number" step={key === "maximum" ? "any" : "1"} min={key === "maximum" ? 0 : key === "minimum_samples" ? 1 : 60} value={guard[key]} onChange={e => change(index, { guardrails: row.guardrails.map((v, i) => i === g ? { ...v, [key]: Number(e.target.value) } : v) })} /></label>)}
          <Button type="button" disabled={row.guardrails.length === 1} onClick={() => change(index, { guardrails: row.guardrails.filter((_, i) => i !== g) })}>Remove limit</Button>
        </fieldset>)}
        <Button type="button" disabled={row.guardrails.length >= 4} onClick={() => {
          const metric = (["error_rate", "latency_ms", "dependency_failure_rate", "session_failure_rate"] as const).find(m => !row.guardrails.some(g => g.metric === m));
          if (metric) change(index, { guardrails: [...row.guardrails, { metric, maximum: metric === "latency_ms" ? 1000 : 0.05, minimum_samples: 100, window_seconds: 300 }] });
        }}>Add safety limit</Button>
        <Button type="button" onClick={() => setExperiments(rows => rows.filter((_, i) => i !== index))}>Remove experiment</Button>
      </fieldset>)}
      <Button type="button" disabled={experiments.length >= 8} onClick={() => setExperiments(rows => [...rows, {
        draftId: nextId.current++, key: "", control: "control", variants: ["control", "treatment"], weights: [0.5, 0.5], metrics: ["completed"], disabled: true,
        guardrails: [{ metric: "error_rate", maximum: 0.05, minimum_samples: 100, window_seconds: 300 }],
      }])}>Add experiment</Button>
      <Button type="submit">Save configuration</Button>
      </fieldset>
    </form>}
  </main>;
}

function Weights({ value, label, onChange }: { value: number[]; label: string; onChange: (value: number[]) => void }) {
  const [draft, setDraft] = useState(value.join(","));
  return <input aria-label={label} value={draft} maxLength={160} onChange={e => {
    setDraft(e.target.value);
    onChange(e.target.value.split(",").map(v => v.trim() ? Number(v) : Number.NaN));
  }} />;

}
