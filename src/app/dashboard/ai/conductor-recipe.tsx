"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const schema = "hypermesh.conductor.recipe.v1";
const tiers = ["cheap", "frontier"] as const;
type Settings = { model: string; max_output_tokens: number; context_window_tokens?: number };
type Recipe = { schema: typeof schema; cheap: Settings; frontier: Settings; max_task_output_tokens?: number };

function validLimit(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2147483647;
}

export function parseRecipe(text: string): Recipe {
  const value = JSON.parse(text);
  if (value?.schema !== schema || Object.keys(value).some(key => !["schema", ...tiers, "max_task_output_tokens"].includes(key)))
    throw new Error("Expected a Conductor v1 recipe with cheap and frontier tiers.");
  if ("max_task_output_tokens" in value && !validLimit(value.max_task_output_tokens))
    throw new Error("Enter a positive 32-bit output limit for the task.");
  for (const tier of tiers) {
    const row = value[tier];
    if (!row || Object.keys(row).some(key => !["model", "max_output_tokens", "context_window_tokens"].includes(key)) ||
        typeof row.model !== "string" || !row.model.trim())
      throw new Error(`Enter the configured model ID for the ${tier} tier.`);
    if ("context_window_tokens" in row && !validLimit(row.context_window_tokens))
      throw new Error(`Enter a positive 32-bit context window for the ${tier} tier.`);
    if (!validLimit(row.max_output_tokens))
      throw new Error(`Enter a positive 32-bit output limit for the ${tier} tier.`);
  }
  return value;
}

export function ConductorRecipe() {
  const [recipe, setRecipe] = useState<Recipe>({
    schema, cheap: { model: "", max_output_tokens: 256 }, frontier: { model: "", max_output_tokens: 1024 },
  });
  const [windows, setWindows] = useState({ cheap: "", frontier: "" });
  const [taskLimit, setTaskLimit] = useState("");
  const [error, setError] = useState("");
  function download() {
    try {
      const input = taskLimit.trim();
      if (input && !/^\d+$/.test(input)) throw new Error("Enter a whole number for the task output limit.");
      const output = { ...recipe, max_task_output_tokens: input ? Number(input) : undefined };
      for (const tier of tiers) {
        const window = windows[tier].trim();
        if (window && !/^\d+$/.test(window)) throw new Error(`Enter a whole number for the ${tier} context window.`);
        output[tier] = { ...recipe[tier], context_window_tokens: window ? Number(window) : undefined };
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
      </fieldset>)}
      <p id="context-window-help" className="text-sm text-muted-foreground">
        The context window covers input and output for one generation. To enforce it, set <code>input_counter</code> to <code>vllm</code> on that tier in your Conductor endpoints file.
      </p>
      <Label htmlFor="task-output-limit">Maximum output tokens per task (optional)</Label>
      <Input id="task-output-limit" aria-describedby="task-output-help" type="text" inputMode="numeric"
        value={taskLimit} onChange={e => setTaskLimit(e.target.value)} />
      <p id="task-output-help" className="text-sm text-muted-foreground">
        Shared across both tiers and all steps in the task. Leave blank to use only the tier limits.
      </p>
      <Button type="button" onClick={download}>Download recipe</Button>
      <p className="text-sm text-muted-foreground">Set recipe_file in your Conductor endpoints file to load this recipe.</p>
      {error && <p role="alert">{error}</p>}
    </CardContent></Card>;
}
