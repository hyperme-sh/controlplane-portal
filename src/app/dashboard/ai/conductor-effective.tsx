"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { effectiveLimits, effectiveTiers, routingClasses, parseEffectiveConfiguration, type EffectiveConfiguration } from "@/lib/conductor-effective";
const labels = { max_output_tokens: "Output tokens per generation", max_task_tokens: "Combined tokens per task", max_task_output_tokens: "Output tokens per task", context_window_tokens: "Context window tokens" };
// The enclosing scope-keyed dashboard unmounts local state on authority changes.
export function ConductorEffective() {
  const [snapshot, setSnapshot] = useState<EffectiveConfiguration | null>(null);
  const [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(() => () => { generation.current += 1; }, []);
  return <section aria-label="Imported Conductor configuration" className="space-y-3 border-t pt-4">
    <h3 className="font-medium">Effective configuration snapshot</h3>
    <p className="text-sm text-muted-foreground">Load a saved Conductor configuration response to inspect its models, recipe revisions and limits. This local snapshot may be out of date and does not verify deployment capabilities or change your draft.</p>
    <Label htmlFor="effective-config-import">Load configuration snapshot</Label>
    <Input id="effective-config-import" type="file" accept=".json,application/json" aria-describedby={error ? "effective-config-error" : undefined} aria-invalid={Boolean(error)} onChange={async event => {
      const version = ++generation.current;
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      try {
        if (file.size > 65536) throw new Error("Oversized snapshot");
        const parsed = parseEffectiveConfiguration(await file.text());
        if (version !== generation.current) return;
        setSnapshot(parsed); setError("");
      } catch {
        if (version === generation.current) setError("Could not load the snapshot. Use a valid Conductor effective-configuration response of 64 KiB or smaller. The previous snapshot is unchanged.");
      }
    }} />
    {error && <p id="effective-config-error" role="alert">{error}</p>}
    {snapshot && <>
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
      <p className="text-sm text-muted-foreground">Other runtime policies may impose lower limits. This snapshot does not report remaining allowance or usage.</p>
    </>}
    <Button type="button" variant="outline" onClick={() => { generation.current += 1; setSnapshot(null); setError(""); }}>Clear configuration snapshot</Button>
  </section>;
}
