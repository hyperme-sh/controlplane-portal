"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const schema = "hypermesh.conductor.recipe.v1";
const tiers = ["cheap", "frontier"] as const;
type Settings = { model: string; max_output_tokens: number };
type Recipe = { schema: typeof schema; cheap: Settings; frontier: Settings };

export function parseRecipe(text: string): Recipe {
  const value = JSON.parse(text);
  if (value?.schema !== schema || Object.keys(value).sort().join() !== "cheap,frontier,schema")
    throw new Error("Expected a Conductor v1 recipe with cheap and frontier tiers.");
  for (const tier of tiers) {
    const row = value[tier];
    if (!row || Object.keys(row).sort().join() !== "max_output_tokens,model" ||
        typeof row.model !== "string" || !row.model.trim())
      throw new Error(`Enter the configured model ID for the ${tier} tier.`);
    if (!Number.isInteger(row.max_output_tokens) || row.max_output_tokens < 1 || row.max_output_tokens > 2147483647)
      throw new Error(`Enter a positive 32-bit output limit for the ${tier} tier.`);
  }
  return value;
}

export function ConductorRecipe() {
  const [recipe, setRecipe] = useState<Recipe>({
    schema, cheap: { model: "", max_output_tokens: 256 }, frontier: { model: "", max_output_tokens: 1024 },
  });
  const [error, setError] = useState("");
  function download() {
    try {
      const text = JSON.stringify(recipe, null, 2);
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
          setRecipe(parseRecipe(await file.text())); setError("");
        } catch (err) { setError((err as Error).message); }
      }} />
      {tiers.map(tier => <fieldset key={tier} className="grid gap-2 sm:grid-cols-2">
        <legend className="capitalize">{tier} tier</legend>
        <Label>Model ID<Input value={recipe[tier].model} onChange={e =>
          setRecipe({ ...recipe, [tier]: { ...recipe[tier], model: e.target.value } })} /></Label>
        <Label>Maximum output tokens<Input type="number" min={1} max={2147483647} value={recipe[tier].max_output_tokens || ""} onChange={e =>
          setRecipe({ ...recipe, [tier]: { ...recipe[tier], max_output_tokens: Number(e.target.value) } })} /></Label>
      </fieldset>)}
      <Button type="button" onClick={download}>Download recipe</Button>
      <p className="text-sm text-muted-foreground">Set recipe_file in your Conductor endpoints file to load this recipe.</p>
      {error && <p role="alert">{error}</p>}
    </CardContent></Card>;
}
