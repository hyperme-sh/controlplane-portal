import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { hypermeshFetch, portalFetchStatus } from "@/lib/portal-fetch";

export const FLEET_URL = "/api/v1/hypermesh/fleet";
export const FLEET_PAGE = "/dashboard/hypermesh/fleet";
export const BUNDLES = ["thin-v1", "pack-v1"] as const;
export const BENCHMARK_CLASSES = ["agx-large", "nx-volume"] as const;
export type Bundle = typeof BUNDLES[number];
export type FleetRole = "admin" | "leaser";

export type ModelRevision = {
  revision_id: string;
  model_id: string;
  title: string;
  file_hash: string;
  source_ref: string;
  size_bytes: number;
  context_tokens: number;
  runtime: "nvidia";
  runtime_image: string;
  classes: string[];
  bundles: Bundle[];
};

export type Selector = { class_id: string } | { device_ids: string[] };
export type FleetAction =
  | { kind: "benchmark"; revision_id: string; bundle: Bundle; interval_seconds?: number }
  | { kind: "pause"; held: boolean }
  | { kind: "model-block"; model_id: string; blocked: boolean }
  | { kind: "software"; command: { action: "update" | "revert"; expected_sha256: string; target_sha256: string; expires_at: string } }
  | { kind: "retire" };

export type FleetTarget = { device_id: string; class_id: string; host_name: string | null; reason?: string | null };
export type ActionDraft = { selector: Selector; action: FleetAction };
export type ActionPreview = { target_digest: string; targets: FleetTarget[] };
export type ModelPreview = { model: ModelRevision; affected_hosts: Record<string, FleetTarget[]> };
export type ModelRow = { request_id: string; terms: ModelRevision };
export type HistoryRow = { request_id: string; kind: FleetAction["kind"]; created_at: string };
export type Measurement = {
  decode_tok_s?: number | null;
  prefill_tok_s?: number | null;
  sample_ms?: number | null;
  measured_at?: string | null;
};
type Result = { state: string; reason?: string | null; measurement?: Measurement | null; completed_at?: string | null };
export type ActionState = HistoryRow & {
  terms: { action: FleetAction };
  cancelled_at?: string | null;
  targets: (Result & { device_id: string; job_id: string | null })[];
};
export type BenchmarkRun = Result & {
  job_id: string;
  device_id: string;
  started_at: string;
  artifact: {
    file_hash?: string | null;
    runtime?: string | null;
    image_digest?: string | null;
    context_tokens?: number | null;
    class_id?: string | null;
    hardware_shape_signature?: string | null;
    model_revision?: string | null;
    bundle?: string | null;
  };
};

export function createFleetApi(tenantId: string | null, accessToken: string | null) {
  function request<T>(path: string, method: string, body?: unknown, signal?: AbortSignal) {
    const current = getEdgeAuthSnapshot();
    // An old preview may still be visible briefly while the scope provider is
    // switching. Never send that action with another scope's credential.
    if (!accessToken || current.tokenKind !== "tenant_session" || current.tenantId !== tenantId
      || current.accessToken !== accessToken) {
      return Promise.reject(new Error("Your scope changed. Confirm the current scope before continuing."));
    }
    return hypermeshFetch<T>(FLEET_URL + path, {
      method, body: body === undefined ? undefined : JSON.stringify(body), signal, cache: "no-store",
    });
  }

  return {
    models: (signal?: AbortSignal) => request<ModelRow[]>("/admin/models", "GET", undefined, signal),
    previewModel: (data: ModelRevision) => request<ModelPreview>("/admin/models/preview", "POST", data),
    saveModel: (data: ModelRevision) => request<ModelRow>("/admin/models", "PUT", data),
    preview: (role: FleetRole, data: ActionDraft) => request<ActionPreview>(`/${role}/actions/preview`, "POST", data),
    apply: (role: FleetRole, data: ActionDraft & { request_id: string; target_digest: string }) =>
      request<ActionState>(`/${role}/actions`, "PUT", data),
    history: (role: FleetRole, signal?: AbortSignal) => request<HistoryRow[]>(`/${role}/actions`, "GET", undefined, signal),
    detail: (role: FleetRole, id: string, signal?: AbortSignal) => request<ActionState>(`/${role}/actions/${encodeURIComponent(id)}`, "GET", undefined, signal),
    runs: (role: FleetRole, id: string, signal?: AbortSignal) => request<BenchmarkRun[]>(`/${role}/actions/${encodeURIComponent(id)}/runs`, "GET", undefined, signal),
    cancel: (id: string) => request<{ cancelled_at: string }>(`/admin/actions/${encodeURIComponent(id)}/cancel`, "PUT"),
  };
}

export type FleetApi = ReturnType<typeof createFleetApi>;

export function fleetError(error: unknown) {
  if (portalFetchStatus(error) === 403) return "Plane refused this action for your current scope.";
  if (portalFetchStatus(error) === 401) return "Your session expired. Restore your scope and try again.";
  return error instanceof Error && error.message ? error.message : "Could not reach Plane. Try again.";
}

export const ACTION_LABEL: Record<FleetAction["kind"], string> = {
  benchmark: "Benchmark", pause: "Selling hold", software: "Signed software change",
  "model-block": "Model policy", retire: "Retire hosts",
};

export const ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOURCE = /^(bartowski|TheBloke|QuantFactory|ggml-org|lmstudio-community|FyberLabs)\/[A-Za-z0-9._-]+@[0-9a-f]{40}\/[A-Za-z0-9._/-]+\.gguf$/i;
const RUNTIME_IMAGE = /^[a-z0-9][a-z0-9.:_-]*\/[a-z0-9._/-]+:[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$/;
export const DIGEST = /^[a-f0-9]{64}$/;

export function modelValidation(model: ModelRevision): string | null {
  if (!ID.test(model.model_id)) return "Enter a valid model ID using lowercase letters, numbers, dots, dashes or underscores.";
  if (!model.title.trim() || model.title.length > 128) return "Enter a model name of up to 128 characters.";
  if (!model.file_hash.startsWith("sha256:") || !DIGEST.test(model.file_hash.slice(7))) return "Enter the model SHA-256.";
  if (!SOURCE.test(model.source_ref) || model.source_ref.split("@")[1]?.split("/").some(part => !part || part === "." || part === "..")) return "Use a supported immutable repository@commit/file.gguf source.";
  if (!RUNTIME_IMAGE.test(model.runtime_image)) return "Enter a runtime image with a repository and channel tag.";
  if (!Number.isSafeInteger(model.size_bytes) || model.size_bytes < 1 || model.size_bytes > 512 * 2 ** 30) return "Model size must be a whole number of bytes up to 512 GiB.";
  if (!Number.isInteger(model.context_tokens) || model.context_tokens < 512 || model.context_tokens > 131072) return "Context must be between 512 and 131072 tokens.";
  if (!model.classes.length || !model.bundles.length) return "Select at least one target class and benchmark bundle.";
  return null;
}
