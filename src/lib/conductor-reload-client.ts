import { getEdgeAuthSnapshot } from "./edge-openapi";
import { parseEffectiveConfiguration, type EffectiveConfiguration } from "./conductor-effective";
import { readBoundedIdentityJson } from "./device-transfer/bounded-json";

export type ReloadResult = { outcome: "reloaded"; configuration: EffectiveConfiguration } |
  { outcome: "rejected" | "unavailable" | "unknown" };
/** One explicit mutation attempt; never retry an uncertain result. */
export async function reloadAssignedConductor(signal: AbortSignal): Promise<ReloadResult> {
  const auth = getEdgeAuthSnapshot();
  if (signal.aborted || auth.tokenKind !== "tenant_session" || !auth.accessToken || !auth.tenantId || !auth.organizationId)
    return { outcome: "unavailable" };
  try {
    const response = await fetch("/api/conductor/reload", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth.accessToken },
      body: JSON.stringify({ tenant_id: auth.tenantId, organization_id: auth.organizationId }),
      credentials: "same-origin", cache: "no-store", redirect: "error", signal,
    });
    const result = await readBoundedIdentityJson(response, 65536, signal) as Record<string, unknown>;
    const current = getEdgeAuthSnapshot();
    if (signal.aborted || current.accessToken !== auth.accessToken || current.tenantId !== auth.tenantId ||
        current.organizationId !== auth.organizationId || current.tokenKind !== "tenant_session") return { outcome: "unknown" };
    if (response.ok && result?.outcome === "reloaded") {
      const configuration = parseEffectiveConfiguration(JSON.stringify(result.configuration));
      if (configuration.schema !== "hypermesh.conductor.effective.v1") return { outcome: "unknown" };
      return { outcome: "reloaded", configuration };
    }
    if (response.status === 400 && result?.outcome === "rejected") return { outcome: "rejected" };
    if (!response.ok && result?.outcome === "unavailable") return { outcome: "unavailable" };
  } catch { /* The request may have reached Conductor even if its response was lost. */ }
  return { outcome: "unknown" };
}
