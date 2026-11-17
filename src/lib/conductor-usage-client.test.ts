import { afterEach, expect, it, vi } from 'vitest';
import { readTaskUsage } from './conductor-usage-client';
import { parseTaskUsage } from './conductor-usage';
const state = vi.hoisted(() => ({ tokenKind: 'tenant_session', accessToken: 'tenant-token', tenantId: 'tenant', organizationId: 'org' }));
vi.mock('./edge-openapi', () => ({ getEdgeAuthSnapshot: () => ({ ...state }) }));
const task = '00000000-0000-4000-8000-000000000004';
const result = { schema: 'hypermesh.conductor.task-usage.v1', outcome: 'available', usage: { measured_input_tokens: 2, measured_output_tokens: 3, measured_attempts: 1, held_input_tokens: null, held_output_tokens: 7, held_attempts: 1, output_limit: 8, total_limit: null, remaining_output_tokens: 0, remaining_total_tokens: null } };
afterEach(() => { vi.unstubAllGlobals(); state.accessToken = 'tenant-token'; });
it('sends selected scope and task only and accepts conservative exhausted balance', async () => {
  const call = vi.fn(async () => Response.json(result)); vi.stubGlobal('fetch', call);
  expect(await readTaskUsage(task, new AbortController().signal)).toEqual(result.usage);
  expect(JSON.parse(String((call.mock.calls as unknown as [string, RequestInit][])[0][1].body))).toEqual({ tenant_id: 'tenant', organization_id: 'org', task_id: task });
});
it('discards response after session changes', async () => {
  vi.stubGlobal('fetch', async () => { state.accessToken = 'other'; return Response.json(result); });
  await expect(readTaskUsage(task, new AbortController().signal)).rejects.toThrow('Scope changed');
});
it('refuses missing total accounting, inconsistent and unsafe counts', () => {
  for (const change of [{ total_limit: 20, remaining_total_tokens: 10 }, { remaining_output_tokens: 1 }, { measured_attempts: -1 }, { measured_input_tokens: Number.MAX_SAFE_INTEGER + 1 }]) expect(() => parseTaskUsage({ ...result, usage: { ...result.usage, ...change } })).toThrow();
});
