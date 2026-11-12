import { z } from "zod";
import { publicApiUrl } from "./service-urls";

const label = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
export const audienceSchema = z.enum(["s3r.ch", "hyperme.sh", "portal"]);
export type Audience = z.infer<typeof audienceSchema>;
const guardrail = z.strictObject({
  metric: z.enum(["error_rate", "latency_ms", "dependency_failure_rate", "session_failure_rate"]),
  maximum: z.number().finite().min(0), minimum_samples: z.number().int().min(1).max(1000000),
  window_seconds: z.number().int().min(60).max(86400),
}).refine(g => g.metric === "latency_ms" || g.maximum <= 1);
export const experimentSchema = z.strictObject({
  key: label, control: label, variants: z.array(label).min(2).max(8),
  weights: z.array(z.number().finite().min(0).max(1)).min(2).max(8),
  metrics: z.array(label).min(1).max(16), guardrails: z.array(guardrail).min(1).max(4), disabled: z.boolean(),
}).refine(e => new Set(e.variants).size === e.variants.length && e.variants.includes(e.control)
  && e.weights.length === e.variants.length && Math.abs(e.weights.reduce((a,b) => a+b, 0)-1) <= 1e-9
  && new Set(e.metrics).size === e.metrics.length && new Set(e.guardrails.map(g => g.metric)).size === e.guardrails.length);
export const configurationSchema = z.strictObject({
  tenant: z.string().uuid().refine(v => v !== "00000000-0000-0000-0000-000000000000"),
  audience: audienceSchema, sequence: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  experiments: z.array(experimentSchema).max(8),
}).refine(c => new Set(c.experiments.map(e => e.key)).size === c.experiments.length);
export type Configuration = z.infer<typeof configurationSchema>;
export type Experiment = z.infer<typeof experimentSchema>;
export type ExperimentAuth = { tenant: string; token: string };
export class ConfigurationError extends Error {}
export class DraftValidationError extends ConfigurationError {}
const problem = (status: number) => status === 401 || status === 403 ? "Current network owner access is required."
  : status === 412 || status === 409 ? "Configuration changed. Reload before saving again."
  : "Experiment configuration is unavailable. Please try again.";

export async function configurationRequest(auth: ExperimentAuth, audience: Audience, signal: AbortSignal,
  update?: { previous: number | null; experiments: Experiment[] }): Promise<Configuration | null> {
  if (!z.string().uuid().safeParse(auth.tenant).success || !auth.token || !audienceSchema.safeParse(audience).success)
    throw new ConfigurationError("Select a signed network session first.");
  let body: string | undefined;
  const headers: Record<string, string> = { Authorization: `Bearer ${auth.token}`, "X-Tenant-ID": auth.tenant };
  if (update) {
    const parsed = configurationSchema.safeParse({ tenant: auth.tenant, audience,
      sequence: update.previous === null ? 1 : update.previous + 1, experiments: update.experiments });
    if (!parsed.success) throw new DraftValidationError("Check names, variants, weights and guardrail limits before saving.");
    body = JSON.stringify(parsed.data);
    if (new TextEncoder().encode(body).length > 32768) throw new DraftValidationError("Configuration is too large.");
    headers[update.previous === null ? "If-None-Match" : "If-Match"] = update.previous === null ? "*" : `"${update.previous}"`;
    headers["Content-Type"] = "application/json";
  }
  const result = await fetch(`${publicApiUrl()}/api/v1/storage/tenant/experiments/${audience}`, {
    method: update ? "PUT" : "GET", headers, body, signal, credentials: "omit", cache: "no-store", redirect: "error",
  });
  if ((!update && result.status === 404) || result.status !== (update?.previous === null ? 201 : 200)) {
    await result.body?.cancel();
    if (!update && result.status === 404) return null;
    throw new ConfigurationError(problem(result.status));
  }
  if (!result.body) throw new ConfigurationError(problem(503));
  const reader = result.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 32768) throw new ConfigurationError(problem(503));
      chunks.push(value);
    }
  } finally { await reader.cancel(); reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const raw = new TextDecoder().decode(bytes);
  let value: Configuration;
  try { value = configurationSchema.parse(JSON.parse(raw)); }
  catch { throw new ConfigurationError(problem(503)); }
  if (value.tenant !== auth.tenant || value.audience !== audience
      || result.headers.get("etag") !== `"${value.sequence}"`
      || (update && value.sequence !== (update.previous === null ? 1 : update.previous + 1)))
    throw new ConfigurationError(problem(503));
  return value;
}
