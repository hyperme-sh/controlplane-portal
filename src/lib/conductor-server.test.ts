import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { conductorRead } from "./conductor-server";
import { routingClasses } from "./conductor-effective";
const scope = { tenant_id: "00000000-0000-4000-8000-000000000001", organization_id: "00000000-0000-4000-8000-000000000002" };
const session = { accountSubject: "actor", accessToken: "oidc-session" };
const secret = "server-only-conductor-token";
const binding = { ...scope, subject: "actor", endpoint: "https://conductor.test", token_env: "PORTAL_CONDUCTOR_PROXY_TOKEN_TEST" };
const policy = { schema: "hypermesh.conductor.effective-policy.v1", tiers: {}, routing: {
  default_class: "parse", class_tiers: Object.fromEntries(routingClasses.map(name => [name, "cheap"])), escalate_when_peak_tokens_above: {},
} };
function request(body: unknown = scope, headers = {}, method = "POST") {
  return new Request("https://portal.test/api/conductor/configuration", { method,
    headers: { Origin: "https://portal.test", "Content-Type": "application/json", Authorization: "Bearer tenant-session", ...headers },
    ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
  });
}
function fetcher(result: unknown = policy, authority: Record<string, unknown> = {}) {
  return vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (String(_url).endsWith("/api/v1/authority/billing-context")) return Response.json({ ...JSON.parse(String(init?.body)), subject: "actor", observed_at: new Date().toISOString(), ...authority });
    return result instanceof Response ? result : Response.json(result);
  });
}
beforeEach(() => {
  vi.stubEnv("AUTH_URL", "https://portal.test");
  vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL", "https://user.test");
  vi.stubEnv("PORTAL_CONDUCTOR_READ_ENABLED", "true");
  vi.stubEnv("PORTAL_CONDUCTOR_READ_BINDINGS", JSON.stringify([binding]));
  vi.stubEnv(binding.token_env, secret);
});
afterEach(() => { vi.unstubAllEnvs(); });
it("requires a valid session and defaults off without making upstream calls", async () => {
  const call = fetcher();
  for (const value of [null, {}, { ...session, authError: "expired" }]) expect((await conductorRead(request(), value, call)).status).toBe(401);
  vi.stubEnv("PORTAL_CONDUCTOR_READ_ENABLED", "");
  expect((await conductorRead(request(), session, call)).status).toBe(503);
  expect(call).not.toHaveBeenCalled();
});
it.each([
  [scope, { Origin: "https://attacker.test" }, "POST", 403],
  [scope, { Origin: "" }, "POST", 403],
  [scope, { "Content-Type": "text/plain" }, "POST", 415],
  [scope, { Authorization: "" }, "POST", 401],
  [scope, {}, "GET", 405],
  [{ ...scope, endpoint: "https://attacker.test" }, {}, "POST", 400],
  [{ ...scope, token: secret }, {}, "POST", 400],
  [{ ...scope, tenant_id: "invalid" }, {}, "POST", 400],
] as const)("rejects invalid request %j %j %s", async (body, headers, method, status) => {
  const call = fetcher(); expect((await conductorRead(request(body, headers, method), session, call)).status).toBe(status);
  expect(call).not.toHaveBeenCalled();
});
it.each([
  [], [binding, binding], [{ ...binding, subject: "another" }], [{ ...binding, tenant_id: scope.organization_id }],
  [{ ...binding, organization_id: scope.tenant_id }], [{ ...binding, endpoint: "http://conductor.test" }],
  [{ ...binding, endpoint: "https://user:password@conductor.test" }], [{ ...binding, endpoint: "https://conductor.test/private" }],
  [{ ...binding, endpoint: "https://conductor.test/?q=secret" }], [{ ...binding, token_env: "AUTH_SECRET" }],
].map(bindings => [bindings]))("requires one explicit valid deployment assignment: %j", async bindings => {
  vi.stubEnv("PORTAL_CONDUCTOR_READ_BINDINGS", JSON.stringify(bindings));
  const call = fetcher(); expect((await conductorRead(request(), session, call)).status).toBeGreaterThanOrEqual(400);
  expect(call).not.toHaveBeenCalled();
});
it.each(["", "too short", "newline\ncredential"])("rejects missing or invalid server credential", async token => {
  vi.stubEnv(binding.token_env, token); const call = fetcher();
  expect((await conductorRead(request(), session, call)).status).toBe(503); expect(call).not.toHaveBeenCalled();
});
it.each([{ subject: "other" }, { tenant_id: scope.organization_id }, { organization_id: scope.tenant_id }, { request_id: "replayed" },
  { version: 2 }, { observed_at: "2000-01-01T00:00:00Z" }, { observed_at: "2999-01-01T00:00:00Z" }, { observed_at: null }])("checks current authority before using the Conductor credential: %j", async override => {
  const call = fetcher(policy, override);
  expect((await conductorRead(request(), session, call)).status).toBe(403); expect(call).toHaveBeenCalledTimes(1);
});
it("keeps both credentials isolated and returns only the bounded policy contract", async () => {
  const call = fetcher(); const response = await conductorRead(request(), session, call);
  expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual(policy); expect(call).toHaveBeenCalledTimes(2);
  expect(call.mock.calls[0][0]).toBe("https://user.test/api/v1/authority/billing-context");
  expect(call.mock.calls[0][1]?.headers).toEqual({ Authorization: "Bearer tenant-session", "X-Tenant-ID": scope.tenant_id, "Content-Type": "application/json" });
  expect(String(call.mock.calls[1][0])).toBe("https://conductor.test/v1/config/policy");
  expect(call.mock.calls[1][1]?.headers).toEqual({ "X-Conductor-Token": secret, Accept: "application/json", "X-Conductor-Policy-View": "conditional-alternatives.v1" });
  for (const [, init] of call.mock.calls) expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
});
it("checks again after a successful read and denies revoked authority", async () => {
  const call = fetcher(); expect((await conductorRead(request(), session, call)).status).toBe(200);
  call.mockClear(); call.mockImplementation(async () => new Response(null, { status: 403 }));
  const denied = await conductorRead(request(), session, call);
  expect(denied.status).toBe(403); expect(denied.headers.get("cache-control")).toContain("no-store"); expect(call).toHaveBeenCalledTimes(1);
});
it.each([{ schema: "hypermesh.conductor.effective.v1", tiers: {} }, { ...policy, secret }, null, { ...policy, routing: {} }])("rejects incompatible or private upstream data: %j", async value => {
  const response = await conductorRead(request(), session, fetcher(value));
  expect(response.status).toBe(503); expect(await response.text()).not.toContain(secret);
});
it("cancels oversized upstream streams and never returns their body", async () => {
  const cancel = vi.fn(); const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("x".repeat(65537))); }, cancel });
  const response = await conductorRead(request(), session, fetcher(new Response(stream)));
  expect(response.status).toBe(503); expect(cancel).toHaveBeenCalled();
});
it("cancels a stalled upstream stream when the caller disconnects", async () => {
  const cancel = vi.fn(); const controller = new AbortController();
  const call = fetcher(new Response(new ReadableStream({ cancel })));
  const input = new Request(request(), { signal: controller.signal });
  const pending = conductorRead(input, session, call);
  await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(2)); controller.abort();
  expect((await pending).status).toBe(503); expect(cancel).toHaveBeenCalled();
});
it("keeps unexpected upstream failures private", async () => {
  const response = await conductorRead(request(), session, vi.fn(async () => { throw Error(secret); }));
  expect(response.status).toBe(503); expect(await response.text()).not.toContain(secret);
});
it("rejects a credential echoed inside an otherwise valid model field, including JSON escapes", async () => {
  const token = 'private-"quoted"-token'; vi.stubEnv(binding.token_env, token);
  const value = { ...policy, tiers: { cheap: { model: 'model-' + token, recipe_sha256: '', max_output_tokens: 1, max_task_tokens: 0, max_task_output_tokens: 0, context_window_tokens: 0, locality: '', required_capabilities: [] } } };
  const response = await conductorRead(request(), session, fetcher(value));
  expect(response.status).toBe(503); expect(await response.text()).not.toContain("quoted");
});
it("bounds incoming bodies before contacting User", async () => {
  const call = fetcher();
  expect((await conductorRead(request({ ...scope, padding: "x".repeat(131073) }), session, call)).status).toBe(503);
  expect(call).not.toHaveBeenCalled();
});
it("bounds User authority responses before contacting Conductor", async () => {
  const call = vi.fn(async () => new Response("x".repeat(8193)));
  expect((await conductorRead(request(), session, call)).status).toBe(503); expect(call).toHaveBeenCalledTimes(1);
});
it("refuses upstream errors without copying private response text", async () => {
  const response = await conductorRead(request(), session, fetcher(new Response(secret, { status: 500 })));
  expect(response.status).toBe(503); expect(await response.text()).not.toContain(secret);
});
it("routes the allowlisted models view through the same fresh authority check", async () => {
  const models = { schema: "hypermesh.conductor.models.v1", tiers: {} };
  const call = fetcher(models);
  const response = await conductorRead(request({ ...scope, view: 'models' }), session, call);
  expect(response.status).toBe(200); expect(await response.json()).toEqual(models);
  expect(String(call.mock.calls[1][0])).toBe('https://conductor.test/v1/config/models');
  expect(JSON.parse(String(call.mock.calls[0][1]?.body))).not.toHaveProperty('view');
  const denied = fetcher(models, { subject: 'other' });
  expect((await conductorRead(request({ ...scope, view: 'models' }), session, denied)).status).toBe(403);
  expect(denied).toHaveBeenCalledTimes(1);
});
it("rejects arbitrary view paths and incompatible model responses", async () => {
  const call = fetcher();
  expect((await conductorRead(request({ ...scope, view: '../reload' }), session, call)).status).toBe(400);
  expect(call).not.toHaveBeenCalled();
  expect((await conductorRead(request({ ...scope, view: 'models' }), session, call)).status).toBe(503);
});
it("validates a draft only after fresh authority and never passes it to User", async () => {
  const recipe = '{"schema":"hypermesh.conductor.recipe.v1","cheap":{"model":"draft-model","max_output_tokens":1}}';
  const result = { schema: 'hypermesh.conductor.recipe-validation.v1', valid: false, field: 'cheap-model' };
  const call = fetcher(result);
  const response = await conductorRead(request({ ...scope, view: 'validate', recipe }), session, call);
  expect(response.status).toBe(200); expect(await response.json()).toEqual(result);
  expect(JSON.parse(String(call.mock.calls[0][1]?.body))).not.toHaveProperty('recipe');
  expect(call.mock.calls[1][1]).toMatchObject({ method: 'POST', body: recipe, headers: { 'X-Conductor-Token': secret, 'Content-Type': 'application/json' } });
  expect(String(call.mock.calls[1][0])).toBe('https://conductor.test/v1/config/validate');
  const denied = fetcher(result, { subject: 'other' });
  expect((await conductorRead(request({ ...scope, view: 'validate', recipe }), session, denied)).status).toBe(403);
  expect(denied).toHaveBeenCalledTimes(1);
});
it("requires validation input and refuses drafts for nonvalidation views", async () => {
  for (const input of [{ ...scope, view: 'validate' }, { ...scope, recipe: '{}' }, { ...scope, view: 'models', recipe: '{}' }, { ...scope, view: 'validate', recipe: '€'.repeat(22000) }]) {
    const call = fetcher(); expect((await conductorRead(request(input), session, call)).status).toBe(400); expect(call).not.toHaveBeenCalled();
  }
});
it("rejects arbitrary error fields and raw upstream messages", async () => {
  const call = fetcher({ schema: 'hypermesh.conductor.recipe-validation.v1', valid: false, field: '/private/path', error: 'raw-secret' });
  const response = await conductorRead(request({ ...scope, view: 'validate', recipe: '{}' }), session, call);
  expect(response.status).toBe(503); expect(await response.text()).not.toContain('raw-secret');
});

it('requires separate preview opt-in before forwarding any text', async () => {
  const call = fetcher();
  const response = await conductorRead(request({ ...scope, view: 'preview', recipe: '{}', tier: 'cheap', text: 'private input' }), session, call);
  expect(response.status).toBe(503); expect(call).not.toHaveBeenCalled();
});
it('binds preview to fresh authority and exact recipe bytes without forwarding tenant credentials or text to User', async () => {
  vi.stubEnv('PORTAL_CONDUCTOR_PREVIEW_ENABLED', 'true');
  const recipe = '{ "schema": "hypermesh.conductor.recipe.v1" }';
  const { createHash } = await import('node:crypto');
  const digest = createHash('sha256').update(JSON.stringify(JSON.parse(recipe))).digest('hex');
  const result = { schema: 'hypermesh.conductor.recipe-preview.v1', scope: 'new-task-before-review', admitted: false,
    recipe_sha256: digest, tier: 'cheap', counted_input_tokens: 10, candidates: 1, input_reservation_tokens: 10,
    output_reservation_tokens: 8, effective_context_window_tokens: 32, context_headroom_tokens: 14,
    remaining_task_tokens: 22, remaining_task_output_tokens: null };
  const input = { ...scope, view: 'preview', recipe, tier: 'cheap', text: 'private input' };
  const call = fetcher(result);
  const response = await conductorRead(request(input), session, call);
  expect(response.status).toBe(200); expect(await response.json()).toEqual(result);
  expect(String(call.mock.calls[0][1]?.body)).not.toContain('private input');
  expect(String(call.mock.calls[1][0])).toBe('https://conductor.test/v1/config/preview');
  expect(call.mock.calls[1][1]?.headers).toEqual({ 'X-Conductor-Token': secret, Accept: 'application/json', 'Content-Type': 'application/json' });
  expect(JSON.parse(String(call.mock.calls[1][1]?.body))).toEqual({ recipe: JSON.parse(recipe), tier: 'cheap', chat: { messages: [{ role: 'user', content: 'private input' }] } });
  for (const override of [{ tier: 'frontier' }, { recipe_sha256: 'a'.repeat(64) }, { admitted: true }, { context_headroom_tokens: 99 }, { raw_prompt: 'private input' }]) {
    expect((await conductorRead(request(input), session, fetcher({ ...result, ...override }))).status).toBe(503);
  }
  const denied = fetcher(result, { subject: 'other' });
  expect((await conductorRead(request(input), session, denied)).status).toBe(403); expect(denied).toHaveBeenCalledTimes(1);
  const refusal = await conductorRead(request(input), session, fetcher(new Response('private input', { status: 422 })));
  expect(refusal.status).toBe(503); expect(await refusal.text()).not.toContain('private input');
  const large = fetcher(result);
  expect((await conductorRead(request({ ...input, text: '🦊'.repeat(16384) }), session, large)).status).toBe(400);
  expect(large).not.toHaveBeenCalled();
});

it('preserves only strict recipe field refusals from preview HTTP 422', async () => {
  vi.stubEnv('PORTAL_CONDUCTOR_PREVIEW_ENABLED', 'true');
  const input = { ...scope, view: 'preview', recipe: '{}', tier: 'cheap', text: 'private input' };
  const refusal = { schema: 'hypermesh.conductor.recipe-validation.v1', valid: false, field: 'cheap-context' };
  const response = await conductorRead(request(input), session, fetcher(Response.json(refusal, { status: 422 })));
  expect(response.status).toBe(200); expect(await response.json()).toEqual(refusal);
  expect(response.headers.get('cache-control')).toContain('no-store');
  for (const body of [
    { ...refusal, field: 'private-provider-text' }, { ...refusal, details: 'private-provider-text' },
    { schema: refusal.schema, valid: true, field: '' }, { error: 'private-provider-text' },
  ]) {
    const denied = await conductorRead(request(input), session, fetcher(Response.json(body, { status: 422 })));
    expect(denied.status).toBe(503); expect(await denied.text()).not.toContain('private-provider-text');
  }
  const otherStatus = await conductorRead(request(input), session, fetcher(Response.json(refusal, { status: 500 })));
  expect(otherStatus.status).toBe(503);
  const cancel = vi.fn();
  const oversized = new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('x'.repeat(4097))); }, cancel }), { status: 422 });
  expect((await conductorRead(request(input), session, fetcher(oversized))).status).toBe(503); expect(cancel).toHaveBeenCalled();
});
