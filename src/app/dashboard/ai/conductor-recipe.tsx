"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTenantSession } from "@/components/tenant-session-context";
import { publicSetting } from "@/lib/public-runtime-config";
import { validateAssignedRecipe } from "@/lib/conductor-client";
import { validationMessage } from "@/lib/conductor-validation";
import { ConductorUsage } from "./conductor-usage";
import { ConductorPreview } from "./conductor-preview";
import { ConductorDraft } from "./conductor-draft";
import { ConductorModels } from "./conductor-models";
import { ConductorEffective } from "./conductor-effective";

const schema = "hypermesh.conductor.recipe.v1";
const tiers = ["cheap", "frontier"] as const;
export const capabilityNames = ["chat", "streaming", "tools", "structured_output", "image", "embeddings", "ocr"] as const;
type Settings = { required_capabilities?: string[] | null; model: string; max_output_tokens: number; context_window_tokens?: number };
type Recipe = { schema: typeof schema; cheap?: Settings; frontier?: Settings; max_task_output_tokens?: number; max_task_tokens?: number };

class RecipeValidationError extends Error {
  constructor(public field: string, message: string) { super(message); }
}

function validLimit(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2147483647;
}

export function parseRecipe(text: string): Recipe {
  const value = JSON.parse(text);
  if (value?.schema !== schema || Object.keys(value).some(key => !["schema", ...tiers, "max_task_output_tokens", "max_task_tokens"].includes(key)))
    throw new Error("Expected a Conductor v1 recipe with cheap or frontier tiers.");
  if (!tiers.some(tier => Object.hasOwn(value, tier)))
    throw new RecipeValidationError("tier-selection", "Include at least one configured tier.");
  if ("max_task_output_tokens" in value && !validLimit(value.max_task_output_tokens))
    throw new RecipeValidationError("task-output-limit", "Enter a positive 32-bit output limit for the task.");
  if ("max_task_tokens" in value && !validLimit(value.max_task_tokens))
    throw new RecipeValidationError("task-total-limit", "Enter a positive 32-bit combined token limit for the task.");
  for (const tier of tiers) {
    if (!Object.hasOwn(value, tier)) continue;
    const row = value[tier];
    if (!row || Object.keys(row).some(key => !["model", "max_output_tokens", "context_window_tokens", "required_capabilities"].includes(key)) ||
        typeof row.model !== "string" || !row.model.trim())
      throw new RecipeValidationError(`${tier}-model`, `Enter the configured model ID for the ${tier} tier.`);
    if (row.required_capabilities != null && (!Array.isArray(row.required_capabilities) ||
        row.required_capabilities.some((name: unknown) => typeof name !== "string" || !capabilityNames.includes(name as typeof capabilityNames[number]))))
      throw new RecipeValidationError(`${tier}-capabilities`, `Choose supported required capabilities for the ${tier} tier.`);
    if ("context_window_tokens" in row && !validLimit(row.context_window_tokens))
      throw new RecipeValidationError(`${tier}-context`, `Enter a positive 32-bit context window for the ${tier} tier.`);
    if (!validLimit(row.max_output_tokens))
      throw new RecipeValidationError(`${tier}-output`, `Enter a positive 32-bit output limit for the ${tier} tier.`);
  }
  return value;
}

function optionalLimit(text: string, label: string, field: string): number | undefined {
  const input = text.trim();
  if (!input) return undefined;
  if (!/^\d+$/.test(input)) throw new RecipeValidationError(field, `Enter a whole number for the ${label}.`);
  return Number(input);
}

export function ConductorRecipe() {
  const [previewRevision, setPreviewRevision] = useState(0);
  const [enabled, setEnabled] = useState({ cheap: true, frontier: true });
  const [recipe, setRecipe] = useState<Recipe & { cheap: Settings; frontier: Settings }>({
    schema, cheap: { model: "", max_output_tokens: 256 }, frontier: { model: "", max_output_tokens: 1024 },
  });
  const [windows, setWindows] = useState({ cheap: "", frontier: "" });
  const [taskLimit, setTaskLimit] = useState("");
  const [combinedLimit, setCombinedLimit] = useState("");
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState("");
  const tenant = useTenantSession();
  const [validation, setValidation] = useState("");
  const [validating, setValidating] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const loadVersion = useRef(0);
  useEffect(() => {
    loadVersion.current += 1; pending.current?.abort(); setValidation(""); setValidating(false); setError(""); setErrorField("");
    return () => { loadVersion.current += 1; pending.current?.abort(); };
  }, [tenant.accessToken, tenant.tokenKind, tenant.switching, tenant.switchError]);
  useEffect(() => () => { loadVersion.current += 1; }, []);
  function edited() {
    setPreviewRevision(value => value + 1);
    pending.current?.abort(); setValidation(""); setValidating(false);
    loadVersion.current += 1;
    setError("");
    setErrorField("");
  }
  function errorProps(field: string, help?: string) {
    const invalid = !!error && errorField === field;
    return { "aria-invalid": invalid || undefined,
      "aria-describedby": [help, invalid ? `${field}-error` : undefined].filter(Boolean).join(" ") || undefined };
  }
  function fieldError(field: string) {
    return error && errorField === field ? <p id={`${field}-error`} role="alert">{error}</p> : null;
  }
  function draftText() {
    const output: Recipe = {
      schema,
      max_task_output_tokens: optionalLimit(taskLimit, "task output limit", "task-output-limit"),
      max_task_tokens: optionalLimit(combinedLimit, "combined task token limit", "task-total-limit"),
    };
    for (const tier of tiers) {
      if (enabled[tier]) output[tier] = { ...recipe[tier], context_window_tokens: optionalLimit(windows[tier], `${tier} context window`, `${tier}-context`) };
    }
    const text = JSON.stringify(output, null, 2);
    parseRecipe(text);
    if (new TextEncoder().encode(text).length > 65536) throw new Error("Recipe must be 64 KiB or smaller.");
    return text;
  }
  function rejectRecipeField(field: string) {
    const omitted = tiers.find(tier => !enabled[tier] && field.startsWith(`${tier}-`));
    if (omitted) {
      setError(`The assigned Conductor requires the ${omitted} tier. Include it and check its settings before trying again.`);
      setErrorField("tier-selection");
    } else {
      setError(validationMessage(field)); setErrorField(field === "recipe" ? "" : field);
    }
  }
  async function validate() {
    const version = ++loadVersion.current;
    pending.current?.abort(); const controller = new AbortController(); pending.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setValidating(true); setValidation(""); setError(""); setErrorField("");
    try {
      let text: string;
      try { text = draftText(); } catch (err) {
        setError((err as Error).message); setErrorField(err instanceof RecipeValidationError ? err.field : ""); return;
      }
      const result = await validateAssignedRecipe(controller.signal, text);
      if (version !== loadVersion.current || controller.signal.aborted) return;
      if (result.valid) setValidation("Draft accepted by the assigned Conductor at validation time. Nothing was saved or reloaded; this is not an input estimate or remaining allowance.");
      else {
        rejectRecipeField(result.field);
      }
    } catch {
      if (version === loadVersion.current) setValidation("Runtime validation is unavailable. Your draft is unchanged.");
    } finally { clearTimeout(timer); if (version === loadVersion.current) setValidating(false); }
  }
  function applyImported(imported: Recipe) {
          setPreviewRevision(value => value + 1);
          setEnabled({ cheap: !!imported.cheap, frontier: !!imported.frontier });
          setRecipe({ ...imported,
            cheap: imported.cheap ?? { model: "", max_output_tokens: 256 },
            frontier: imported.frontier ?? { model: "", max_output_tokens: 1024 },
          });
          setWindows({
            cheap: imported.cheap?.context_window_tokens?.toString() ?? "",
            frontier: imported.frontier?.context_window_tokens?.toString() ?? "",
          });
          setCombinedLimit(imported.max_task_tokens?.toString() ?? "");
          setTaskLimit(imported.max_task_output_tokens?.toString() ?? "");
  }
  function download() {
    edited();
    try {
      const text = draftText();
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "conductor-recipe.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError("");
    } catch (e) { setError((e as Error).message); setErrorField(e instanceof RecipeValidationError ? e.field : ""); }
  }
  return <Card><CardHeader><CardTitle>Conductor recipe</CardTitle></CardHeader>
    <CardContent><ConductorEffective /></CardContent>
    <CardContent><ConductorModels required={{ cheap: recipe.cheap.required_capabilities ?? [], frontier: recipe.frontier.required_capabilities ?? [] }} onSelect={(tier, model) => {
      edited(); setRecipe(current => ({ ...current, [tier]: { ...current[tier], model } }));
      setEnabled(current => ({ ...current, [tier]: true }));
    }} /></CardContent>
    <CardContent className="space-y-4" onChangeCapture={edited}>
      <Label htmlFor="recipe-import">Load recipe file</Label>
      <Input id="recipe-import" {...errorProps("recipe-import")} type="file" accept=".json,application/json" onChange={async e => {
        const file = e.target.files?.[0];
        const version = ++loadVersion.current;
        if (!file) return;
        try {
          if (file.size > 65536) throw new Error("Recipe must be 64 KiB or smaller.");
          const imported = parseRecipe(await file.text());
          if (version !== loadVersion.current) return;
          applyImported(imported);
          setError("");
        } catch (err) {
          if (version !== loadVersion.current) return;
          setError((err as Error).message); setErrorField("recipe-import");
        }
      }} />
      {fieldError("recipe-import")}
      <fieldset {...errorProps("tier-selection", "tier-selection-help")}>
        <legend>Included tiers</legend>
        <p id="tier-selection-help" className="text-sm text-muted-foreground">
          Include only the tiers configured in your Conductor. Omitted tiers are not exported.
        </p>
        {tiers.map(tier => <Label key={tier} className="mr-4">
          <input type="checkbox" checked={enabled[tier]}
            onChange={e => setEnabled(current => ({ ...current, [tier]: e.target.checked }))} />
          {" "}Include {tier} tier
        </Label>)}
        {fieldError("tier-selection")}
      </fieldset>
      {tiers.map(tier => <fieldset key={tier} disabled={!enabled[tier]} className="grid gap-2 sm:grid-cols-2">
        <legend className="capitalize">{tier} tier</legend>
        <Label>Model ID<Input {...errorProps(`${tier}-model`)} value={recipe[tier].model} onChange={e =>
          setRecipe({ ...recipe, [tier]: { ...recipe[tier], model: e.target.value } })} />{fieldError(`${tier}-model`)}</Label>
        <Label>Maximum output tokens<Input {...errorProps(`${tier}-output`)} type="number" min={1} max={2147483647} value={recipe[tier].max_output_tokens || ""} onChange={e =>
          setRecipe({ ...recipe, [tier]: { ...recipe[tier], max_output_tokens: Number(e.target.value) } })} />{fieldError(`${tier}-output`)}</Label>
        <Label>Context window in tokens (optional)<Input type="text" inputMode="numeric"
          {...errorProps(`${tier}-context`, "context-window-help")} value={windows[tier]} onChange={e =>
            setWindows({ ...windows, [tier]: e.target.value })} />{fieldError(`${tier}-context`)}</Label>
        <fieldset className="sm:col-span-2 space-y-2" {...errorProps(`${tier}-capabilities`)}>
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
          {fieldError(`${tier}-capabilities`)}
        </fieldset>
      </fieldset>)}
      <p id="context-window-help" className="text-sm text-muted-foreground">
        The context window covers input and output for one generation. To enforce it, set <code>input_counter</code> to <code>vllm</code> on that tier in your Conductor endpoints file.
      </p>
      <Label htmlFor="task-output-limit">Maximum output tokens per task (optional)</Label>
      <Input id="task-output-limit" {...errorProps("task-output-limit", "task-output-help")} type="text" inputMode="numeric"
        value={taskLimit} onChange={e => setTaskLimit(e.target.value)} />
      {fieldError("task-output-limit")}
      <p id="task-output-help" className="text-sm text-muted-foreground">
        Caps generated output across both tiers and all steps in the task.
      </p>
      <Label htmlFor="task-total-limit">Maximum combined tokens per task (optional)</Label>
      <Input id="task-total-limit" {...errorProps("task-total-limit", "task-total-help")} type="text" inputMode="numeric"
        value={combinedLimit} onChange={e => setCombinedLimit(e.target.value)} />
      {fieldError("task-total-limit")}
      <p id="task-total-help" className="text-sm text-muted-foreground">
        Counts input and output across all steps in both tiers. Set <code>input_counter</code> to <code>vllm</code> on both tiers in your Conductor endpoints file.
      </p>
      <ConductorUsage />
      <ConductorPreview getDraft={draftText} revision={previewRevision} onReject={rejectRecipeField} />
      <ConductorDraft onReject={field => { setError(validationMessage(field)); setErrorField(field); }} getDraft={draftText} editVersion={() => loadVersion.current} onLoad={text => { const imported = parseRecipe(text); edited(); applyImported(imported); }} />
      <Button type="button" onClick={download}>Download recipe</Button>
      {publicSetting("NEXT_PUBLIC_CONDUCTOR_READ_ENABLED") === "true" && <Button type="button" onClick={validate} disabled={validating || tenant.tokenKind !== "tenant_session" || !tenant.accessToken || tenant.switching || Boolean(tenant.switchError)}>{validating ? "Validating draft…" : "Validate with assigned Conductor"}</Button>}
      {validation && <p role="status">{validation}</p>}
      <p className="text-sm text-muted-foreground">Set recipe_file in your Conductor endpoints file to load this recipe.</p>
      {error && !errorField && <p role="alert">{error}</p>}
    </CardContent></Card>;
}
