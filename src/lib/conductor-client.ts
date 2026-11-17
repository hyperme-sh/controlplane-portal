import { getEdgeAuthSnapshot } from "./edge-openapi";
import { parseEffectiveConfiguration } from "./conductor-effective";
import { readBoundedIdentityJson } from "./device-transfer/bounded-json";
export async function readAssignedConductor(signal: AbortSignal) {
  const auth = getEdgeAuthSnapshot();
  if (auth.tokenKind !== "tenant_session" || !auth.accessToken || !auth.tenantId || !auth.organizationId) throw Error("Select an authorized organization.");
  const response = await fetch("/api/conductor/configuration", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth.accessToken },
    body: JSON.stringify({ tenant_id: auth.tenantId, organization_id: auth.organizationId }),
    credentials: "same-origin", cache: "no-store", redirect: "error", signal,
  });
  if (!response.ok) { void response.body?.cancel().catch(() => {}); throw Error("Could not read assigned Conductor configuration."); }
  const value = parseEffectiveConfiguration(JSON.stringify(await readBoundedIdentityJson(response, 65536, signal)));
  if (value.schema !== "hypermesh.conductor.effective-policy.v1") throw Error("Unsupported Conductor configuration.");
  const current = getEdgeAuthSnapshot();
  if (signal.aborted || current.accessToken !== auth.accessToken || current.tenantId !== auth.tenantId || current.organizationId !== auth.organizationId || current.tokenKind !== "tenant_session") throw Error("Organization authority changed.");
  return value;
}
