import { getEdgeAuthSnapshot } from './edge-openapi';
import { readBoundedIdentityJson } from './device-transfer/bounded-json';
import { parseTaskUsage, taskUuid } from './conductor-usage';
export async function readTaskUsage(task: string, signal: AbortSignal) {
  const task_id = taskUuid.parse(task);
  const auth = getEdgeAuthSnapshot();
  if (auth.tokenKind !== 'tenant_session' || !auth.accessToken || !auth.tenantId || !auth.organizationId) throw Error('Unauthorized scope');
  const response = await fetch('/api/conductor/usage', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.accessToken },
    body: JSON.stringify({ tenant_id: auth.tenantId, organization_id: auth.organizationId, task_id }),
    credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
  });
  if (!response.ok) { void response.body?.cancel().catch(() => {}); throw Error('Usage unavailable'); }
  const result = parseTaskUsage(await readBoundedIdentityJson(response, 4096, signal));
  const current = getEdgeAuthSnapshot();
  if (signal.aborted || current.accessToken !== auth.accessToken || current.tenantId !== auth.tenantId || current.organizationId !== auth.organizationId || current.tokenKind !== 'tenant_session') throw Error('Scope changed');
  return result.usage;
}
