"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { effectiveLimits, effectiveTiers, routingClasses, parseEffectiveConfiguration, type EffectiveConfiguration } from "@/lib/conductor-effective";
import { publicSetting } from "@/lib/public-runtime-config";
import { readAssignedConductor } from "@/lib/conductor-client";
import { useTenantSession } from "@/components/tenant-session-context";
const labels = { max_output_tokens: "Output tokens per generation", max_task_tokens: "Combined tokens per task", max_task_output_tokens: "Output tokens per task", context_window_tokens: "Context window tokens" };
// The enclosing scope-keyed dashboard unmounts local state on authority changes.
export function ConductorEffective() {
  const [snapshot, setSnapshot] = useState<EffectiveConfiguration | null>(null);
  const [error, setError] = useState("");
  const [source, setSource] = useState<"imported" | "assigned">("imported");
  const sourceRef = useRef(source);
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const tenant = useTenantSession();
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1; active.current?.abort(); setBusy(false);
    if (sourceRef.current === "assigned") { setSnapshot(null); setError(""); }
    return () => { generation.current += 1; active.current?.abort(); };
  }, [tenant.accessToken, tenant.tokenKind, tenant.switching, tenant.switchError]);
  return <section aria-label="Conductor configuration snapshot" className="space-y-3 border-t pt-4">
    <h3 className="font-medium">Effective configuration snapshot</h3>
    <p className="text-sm text-muted-foreground">Load a saved Conductor configuration response to inspect its models, recipe revisions and limits. This local snapshot may be out of date and does not verify deployment capabilities or change your draft.</p>
    {publicSetting("NEXT_PUBLIC_CONDUCTOR_READ_ENABLED") === "true" && <Button type="button" disabled={busy || tenant.tokenKind !== "tenant_session" || !tenant.accessToken || tenant.switching || Boolean(tenant.switchError)} onClick={async () => {
      const version = ++generation.current;
      active.current?.abort(); const controller = new AbortController(); active.current = controller;
      const timer = setTimeout(() => controller.abort(), 15000);
      setBusy(true); setError("");
      try {
        const configuration = await readAssignedConductor(controller.signal);
        if (version !== generation.current) return;
        setSnapshot(configuration); sourceRef.current = "assigned"; setSource("assigned");
      } catch {
        if (version === generation.current) setError("Could not read assigned Conductor configuration. Check your organization selection or contact its administrator. The previous snapshot is unchanged.");
      } finally { clearTimeout(timer); if (version === generation.current) setBusy(false); }
    }}>{busy ? "Reading configuration…" : "Read assigned Conductor"}</Button>}
    <Label htmlFor="effective-config-import">Load configuration snapshot</Label>
    <Input id="effective-config-import" type="file" accept=".json,application/json" aria-describedby={error ? "effective-config-error" : undefined} aria-invalid={Boolean(error)} onChange={async event => {
      const version = ++generation.current;
      active.current?.abort(); setBusy(false);
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      try {
        if (file.size > 65536) throw new Error("Oversized snapshot");
        const parsed = parseEffectiveConfiguration(await file.text());
        if (version !== generation.current) return;
        setSnapshot(parsed); sourceRef.current = "imported"; setSource("imported"); setError("");
      } catch {
        if (version === generation.current) setError("Could not load the snapshot. Use a valid Conductor effective-configuration response of 64 KiB or smaller. The previous snapshot is unchanged.");
      }
    }} />
    {error && <p id="effective-config-error" role="alert">{error}</p>}
    {snapshot && <>
      <p role="status">{source === "assigned" ? "Read from your assigned Conductor. This snapshot reflects configuration at read time." : "Imported local snapshot."}</p>
      {effectiveTiers.map(tier => {
        const row = snapshot.tiers[tier];
        return <section key={tier} aria-label={`${tier} effective configuration`} className="space-y-2">
          <h4 className="font-medium capitalize">{tier} tier</h4>
          {row ? <dl className="grid gap-1 sm:grid-cols-2">
            <dt>Model</dt><dd className="break-all">{row.model}</dd>
            <dt>Recipe revision (SHA-256)</dt><dd className="break-all">{row.recipe_sha256 || "No recipe revision reported"}</dd>
            {snapshot.routing && <>
              <dt>Declared locality</dt><dd>{row.locality || "Unspecified"}</dd>
              <dt>Required capabilities</dt><dd>{row.required_capabilities?.join(", ") || "None required by recipe"}</dd>
            </>}
            {effectiveLimits.map(key => <div key={key} className="contents"><dt>{labels[key]}</dt><dd>{row[key] === 0 ? "Not set in recipe" : row[key].toLocaleString("en-US")}</dd></div>)}
          </dl> : <p>Not configured in this snapshot.</p>}
        </section>;
      })}
      {snapshot.routing ? <section aria-label="Snapshot routing rules" className="space-y-2">
        <h4 className="font-medium">Routing rules</h4>
        <p>Default job class: {snapshot.routing.default_class}</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr><th scope="col">Job class</th><th scope="col">Base tier</th><th scope="col">Escalation to frontier</th></tr></thead>
          <tbody>{routingClasses.map(name => {
            const route = snapshot.routing!;
            const tier = route.class_tiers[name];
            const limit = route.escalate_when_peak_tokens_above[name];
            return <tr key={name}><th scope="row">{name}</th>
              <td>{tier}{!snapshot.tiers[tier] && " (not configured)"}</td>
              <td>{limit === undefined ? "No threshold" : `Above ${limit} estimated peak tokens${!snapshot.tiers.frontier ? " (frontier not configured)" : ""}`}</td>
            </tr>;
          })}</tbody>
        </table></div>
        <p className="text-sm text-muted-foreground">These are configured requirements, not verified model capabilities. Routing remains subject to request authorization and downstream policy; a listed tier is not permission to use an alternative model.</p>
      </section> : <p className="text-sm text-muted-foreground">This snapshot does not include routing rules, locality or capability requirements.</p>}
      {snapshot.conditional_alternatives !== undefined && <section aria-label="Conditional model alternatives">
        <h4 className="font-medium">Conditional model alternatives</h4>
        {snapshot.conditional_alternatives.length ? <ul>
          {snapshot.conditional_alternatives.map(({ from_tier, to_tier }) => <li key={from_tier}>
            {snapshot.tiers[from_tier]?.model} may fall back to {snapshot.tiers[to_tier]?.model} after a provider refusal, subject to runtime policy approval.
          </li>)}
        </ul> : <p>No refusal fallback is configured for these models.</p>}
      </section>}
      <p className="text-sm text-muted-foreground">Other runtime policies may impose lower limits. This snapshot does not report remaining allowance or usage.</p>
    </>}
    <Button type="button" variant="outline" onClick={() => { generation.current += 1; active.current?.abort(); setBusy(false); setSnapshot(null); setError(""); }}>Clear configuration snapshot</Button>
  </section>;
}
