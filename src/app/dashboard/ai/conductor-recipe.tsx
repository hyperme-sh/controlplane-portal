"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const schema = "hypermesh.conductor.recipe.v1";
const tiers = ["cheap", "frontier"] as const;
export const capabilityNames = ["chat", "streaming", "tools", "structured_output", "image", "embeddings", "ocr"] as const;
type Settings = { required_capabilities?: string[] | null; model: string; max_output_tokens: number; context_window_tokens?: number };
type Recipe = { schema: typeof schema; cheap: Settings; frontier: Settings; max_task_output_tokens?: number; max_task_tokens?: number };

function validLimit(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2147483647;
}

export function parseRecipe(text: string): Recipe {
  const value = JSON.parse(text);
  if (value?.schema !== schema || Object.keys(value).some(key => !["schema", ...tiers, "max_task_output_tokens", "max_task_tokens"].includes(key)))
    throw new Error("Expected a Conductor v1 recipe with cheap and frontier tiers.");
  if ("max_task_output_tokens" in value && !validLimit(value.max_task_output_tokens))
    throw new Error("Enter a positive 32-bit output limit for the task.");
  if ("max_task_tokens" in value && !validLimit(value.max_task_tokens))
    throw new Error("Enter a positive 32-bit combined token limit for the task.");
  for (const tier of tiers) {
    const row = value[tier];
    if (!row || Object.keys(row).some(key => !["model", "max_output_tokens", "context_window_tokens", "required_capabilities"].includes(key)) ||
        typeof row.model !== "string" || !row.model.trim())
      throw new Error(`Enter the configured model ID for the ${tier} tier.`);
    if (row.required_capabilities != null && (!Array.isArray(row.required_capabilities) ||
        row.required_capabilities.some((name: unknown) => typeof name !== "string" || !capabilityNames.includes(name as typeof capabilityNames[number]))))
      throw new Error(`Choose supported required capabilities for the ${tier} tier.`);
    if ("context_window_tokens" in row && !validLimit(row.context_window_tokens))
      throw new Error(`Enter a positive 32-bit context window for the ${tier} tier.`);
    if (!validLimit(row.max_output_tokens))
      throw new Error(`Enter a positive 32-bit output limit for the ${tier} tier.`);
  }
  return value;
}

function optionalLimit(text: string, label: string): number | undefined {
  const input = text.trim();
  if (!input) return undefined;
  if (!/^\d+$/.test(input)) throw new Error(`Enter a whole number for the ${label}.`);
  return Number(input);
}

export function ConductorRecipe() {
  const [recipe, setRecipe] = useState<Recipe>({
    schema, cheap: { model: "", max_output_tokens: 256 }, frontier: { model: "", max_output_tokens: 1024 },
  });
  const [windows, setWindows] = useState({ cheap: "", frontier: "" });
  const [taskLimit, setTaskLimit] = useState("");
  const [combinedLimit, setCombinedLimit] = useState("");
  const [error, setError] = useState("");
  function download() {
    try {
      const output = {
        ...recipe,
        max_task_output_tokens: optionalLimit(taskLimit, "task output limit"),
        max_task_tokens: optionalLimit(combinedLimit, "combined task token limit"),
      };
      for (const tier of tiers) {
        output[tier] = { ...recipe[tier], context_window_tokens: optionalLimit(windows[tier], `${tier} context window`) };
      }
      const text = JSON.stringify(output, null, 2);
      parseRecipe(text);
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "conductor-recipe.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError("");
    } catch (e) { setError((e as Error).message); }
  }
  return <Card><CardHeader><CardTitle>Conductor recipe</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <Label htmlFor="recipe-import">Load recipe file</Label>
      <Input id="recipe-import" type="file" accept=".json,application/json" onChange={async e => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          if (file.size > 65536) throw new Error("Recipe must be 64 KiB or smaller.");
          const imported = parseRecipe(await file.text());
          setRecipe(imported);
          setWindows({
            cheap: imported.cheap.context_window_tokens?.toString() ?? "",
            frontier: imported.frontier.context_window_tokens?.toString() ?? "",
          });
          setCombinedLimit(imported.max_task_tokens?.toString() ?? "");
          setTaskLimit(imported.max_task_output_tokens?.toString() ?? "");
          setError("");
        } catch (err) { setError((err as Error).message); }
      }} />
      {tiers.map(tier => <fieldset key={tier} className="grid gap-2 sm:grid-cols-2">
        <legend className="capitalize">{tier} tier</legend>
        <Label>Model ID<Input value={recipe[tier].model} onChange={e =>
          setRecipe({ ...recipe, [tier]: { ...recipe[tier], model: e.target.value } })} /></Label>
        <Label>Maximum output tokens<Input type="number" min={1} max={2147483647} value={recipe[tier].max_output_tokens || ""} onChange={e =>
          setRecipe({ ...recipe, [tier]: { ...recipe[tier], max_output_tokens: Number(e.target.value) } })} /></Label>
        <Label>Context window in tokens (optional)<Input type="text" inputMode="numeric"
          aria-describedby="context-window-help" value={windows[tier]} onChange={e =>
            setWindows({ ...windows, [tier]: e.target.value })} /></Label>
        <fieldset className="sm:col-span-2 space-y-2">
          <legend>Required capabilities for {tier}</legend>
          <p className="text-sm text-muted-foreground">Conductor must verify these capabilities for the configured deployment before accepting this recipe.</p>
          <div className="flex flex-wrap gap-3">{capabilityNames.map(name => <Label key={name}>
            <input type="checkbox" checked={recipe[tier].required_capabilities?.includes(name) ?? false}
              onChange={e => setRecipe(current => ({ ...current, [tier]: { ...current[tier],
                required_capabilities: e.target.checked
                  ? [...(current[tier].required_capabilities ?? []), name]
                  : (current[tier].required_capabilities ?? []).filter(value => value !== name),
              } }))} /> {name.replaceAll("_", " ")}
          </Label>)}</div>
        </fieldset>
      </fieldset>)}
      <p id="context-window-help" className="text-sm text-muted-foreground">
        The context window covers input and output for one generation. To enforce it, set <code>input_counter</code> to <code>vllm</code> on that tier in your Conductor endpoints file.
      </p>
      <Label htmlFor="task-output-limit">Maximum output tokens per task (optional)</Label>
      <Input id="task-output-limit" aria-describedby="task-output-help" type="text" inputMode="numeric"
        value={taskLimit} onChange={e => setTaskLimit(e.target.value)} />
      <p id="task-output-help" className="text-sm text-muted-foreground">
        Caps generated output across both tiers and all steps in the task.
      </p>
      <Label htmlFor="task-total-limit">Maximum combined tokens per task (optional)</Label>
      <Input id="task-total-limit" aria-describedby="task-total-help" type="text" inputMode="numeric"
        value={combinedLimit} onChange={e => setCombinedLimit(e.target.value)} />
      <p id="task-total-help" className="text-sm text-muted-foreground">
        Counts input and output across all steps in both tiers. Set <code>input_counter</code> to <code>vllm</code> on both tiers in your Conductor endpoints file.
      </p>
      <Button type="button" onClick={download}>Download recipe</Button>
      <p className="text-sm text-muted-foreground">Set recipe_file in your Conductor endpoints file to load this recipe.</p>
      {error && <p role="alert">{error}</p>}
    </CardContent></Card>;
}
