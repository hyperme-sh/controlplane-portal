import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { conductorUsage } from './conductor-usage-server';
const tenant_id = '00000000-0000-4000-8000-000000000001', organization_id = '00000000-0000-4000-8000-000000000002';
const owner_id = '00000000-0000-4000-8000-000000000003', task_id = '00000000-0000-4000-8000-000000000004';
const input = { tenant_id, organization_id, task_id };
const session = { accountSubject: 'oidc-subject-not-owner', accessToken: 'oidc-token' };
const binding = { tenant_id, organization_id, owner_id, endpoint: 'https://conductor.test', token_env: 'PORTAL_CONDUCTOR_USAGE_TOKEN_TEST' };
const secret = 'private-task-query-credential-000000000';
const result = { schema: 'hypermesh.conductor.task-usage.v1', outcome: 'available', usage: {
  measured_input_tokens: 10, measured_output_tokens: 20, measured_attempts: 1,
  held_input_tokens: 5, held_output_tokens: 25, held_attempts: 1,
  output_limit: 100, total_limit: 200, remaining_output_tokens: 55, remaining_total_tokens: 140,
} };
function request(body: unknown = input, headers = {}, signal?: AbortSignal) {
  return new Request('https://portal.test/api/conductor/usage', { method: 'POST', headers: { Origin: 'https://portal.test', 'Content-Type': 'application/json', Authorization: 'Bearer tenant-session', ...headers }, body: JSON.stringify(body), signal });
}
function fetcher(overrides = {}, output: unknown = result) {
  return vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => String(_url).includes('billing-context') ? Response.json({ ...JSON.parse(String(init?.body)), subject: session.accountSubject, user_id: owner_id, observed_at: new Date().toISOString(), ...overrides }) : Response.json(output));
}
beforeEach(() => {
  vi.stubEnv('AUTH_URL', 'https://portal.test'); vi.stubEnv('NEXT_PUBLIC_USER_SERVICE_URL', 'https://user.test');
  vi.stubEnv('PORTAL_CONDUCTOR_USAGE_ENABLED', 'true'); vi.stubEnv('PORTAL_CONDUCTOR_USAGE_BINDINGS', JSON.stringify([binding])); vi.stubEnv(binding.token_env, secret);
});
afterEach(() => vi.unstubAllEnvs());
it('uses fresh canonical authority and keeps separate credentials at their assigned services', async () => {
  const call = fetcher(), response = await conductorUsage(request(), session, call);
  expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('private, no-store'); expect(await response.json()).toEqual(result);
  expect(call.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer tenant-session' });
  expect(String(call.mock.calls[1][0])).toBe('https://conductor.test/v1/tasks/usage');
  expect(call.mock.calls[1][1]?.headers).toEqual({ 'X-Conductor-Task-Usage-Token': secret, 'Content-Type': 'application/json' });
  expect(JSON.parse(String(call.mock.calls[1][1]?.body))).toEqual({ ...input, owner_id });
  for (const [, init] of call.mock.calls) expect(init).toMatchObject({ cache: 'no-store', redirect: 'error' });
});
it('requires session and defaults off', async () => {
  const call = fetcher(); expect((await conductorUsage(request(), null, call)).status).toBe(401);
  vi.stubEnv('PORTAL_CONDUCTOR_USAGE_ENABLED', ''); expect((await conductorUsage(request(), session, call)).status).toBe(503); expect(call).not.toHaveBeenCalled();
});
it.each([{ user_id: session.accountSubject }, { user_id: task_id }, { user_id: null }, { subject: 'other' }, { tenant_id: owner_id }, { organization_id: owner_id }, { request_id: 'replay' }, { observed_at: '2000-01-01T00:00:00Z' }, { observed_at: '2999-01-01T00:00:00Z' }])('refuses mismatched or stale authority %j', async override => {
  const call = fetcher(override); expect((await conductorUsage(request(), session, call)).status).toBe(403); expect(call).toHaveBeenCalledTimes(1);
});
it.each([{ ...input, owner_id }, { ...input, task_id: 'invalid' }, { ...input, token: secret }, { ...input, endpoint: 'https://evil.test' }])('rejects browser authority %j', async body => {
  const call = fetcher(); expect((await conductorUsage(request(body), session, call)).status).toBe(400); expect(call).not.toHaveBeenCalled();
});
it.each([{ Origin: 'https://evil.test' }, { Authorization: '' }, { 'Content-Type': 'text/plain' }])('rejects request %j', async headers => {
  const call = fetcher(); expect((await conductorUsage(request(input, headers), session, call)).status).toBeGreaterThanOrEqual(400); expect(call).not.toHaveBeenCalled();
});
it.each([[binding, binding], [{ ...binding, endpoint: 'http://conductor.test' }], [{ ...binding, token_env: 'AUTH_SECRET' }], [{ ...binding, endpoint: 'https://conductor.test/path' }]])('rejects invalid assignments %j', async (...bindings) => {
  vi.stubEnv('PORTAL_CONDUCTOR_USAGE_BINDINGS', JSON.stringify(bindings)); const call = fetcher(); expect((await conductorUsage(request(), session, call)).status).toBe(503); expect(call).not.toHaveBeenCalled();
});
it('does not query after request cancellation during authority lookup', async () => {
  const controller = new AbortController(), call = fetcher(); const base = call.getMockImplementation()!;
  call.mockImplementation(async (...args) => { const response = await base(...args); controller.abort(); return response; });
  expect((await conductorUsage(request(input, {}, controller.signal), session, call)).status).toBe(503); expect(call).toHaveBeenCalledTimes(1);
});
it('refuses malformed upstream values and never returns arbitrary fields', async () => {
  for (const output of [{ ...result, secret }, { ...result, usage: { ...result.usage, remaining_total_tokens: 999 } }, { ...result, usage: { ...result.usage, measured_input_tokens: Number.MAX_SAFE_INTEGER + 1 } }]) {
    expect((await conductorUsage(request(), session, fetcher({}, output))).status).toBe(503);
  }
});
