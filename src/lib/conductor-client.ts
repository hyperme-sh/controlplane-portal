import { parsePreviewOutcome } from "./conductor-preview";
import { parseRecipeValidation } from "./conductor-validation";
import { parseConductorModels } from "./conductor-models";
import { getEdgeAuthSnapshot } from "./edge-openapi";
import { parseEffectiveConfiguration } from "./conductor-effective";
import { readBoundedIdentityJson } from "./device-transfer/bounded-json";
async function readAssigned<T>(signal: AbortSignal, view: "policy" | "models" | "validate" | "preview", parse: (text: string) => T, recipe?: string, preview?: { tier: "cheap" | "frontier"; text: string }) {
  const auth = getEdgeAuthSnapshot();
  if (auth.tokenKind !== "tenant_session" || !auth.accessToken || !auth.tenantId || !auth.organizationId) throw Error("Select an authorized organization.");
  const response = await fetch("/api/conductor/configuration", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth.accessToken },
    body: JSON.stringify({ tenant_id: auth.tenantId, organization_id: auth.organizationId, ...(view !== "policy" ? { view } : {}), ...(recipe === undefined ? {} : { recipe }), ...preview }),
    credentials: "same-origin", cache: "no-store", redirect: "error", signal,
  });
  if (!response.ok) { void response.body?.cancel().catch(() => {}); throw Error("Could not read assigned Conductor configuration."); }
  const value = parse(JSON.stringify(await readBoundedIdentityJson(response, 65536, signal)));
  const current = getEdgeAuthSnapshot();
  if (signal.aborted || current.accessToken !== auth.accessToken || current.tenantId !== auth.tenantId || current.organizationId !== auth.organizationId || current.tokenKind !== "tenant_session") throw Error("Organization authority changed.");
  return value;
}

export function readAssignedConductor(signal: AbortSignal) {
  return readAssigned(signal, "policy", text => {
    const value = parseEffectiveConfiguration(text);
    if (value.schema !== "hypermesh.conductor.effective-policy.v1") throw Error("Unsupported Conductor configuration.");
    return value;
  });
}
export function readAssignedModels(signal: AbortSignal) {
  return readAssigned(signal, "models", parseConductorModels);
}

export function validateAssignedRecipe(signal: AbortSignal, recipe: string) {
  if (new TextEncoder().encode(recipe).length > 65536) throw Error("Recipe must be 64 KiB or smaller.");
  return readAssigned(signal, "validate", parseRecipeValidation, recipe);
}

export function previewAssignedRecipe(signal: AbortSignal, recipe: string, tier: "cheap" | "frontier", text: string) {
  return readAssigned(signal, "preview", parsePreviewOutcome, recipe, { tier, text });
}
