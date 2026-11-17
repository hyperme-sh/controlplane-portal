import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { conductorReload } from "./conductor-reload-server";
const scope = { tenant_id: "00000000-0000-4000-8000-000000000001", organization_id: "00000000-0000-4000-8000-000000000002" };
const session = { accountSubject: "actor", accessToken: "oidc-session" };
const secret = "server-only-conductor-token";
const binding = { ...scope, subject: "actor", endpoint: "https://conductor.test", token_env: "PORTAL_CONDUCTOR_RELOAD_TOKEN_TEST" };
const policy = { schema: "hypermesh.conductor.effective.v1", tiers: {} };
function request(body: unknown = scope, headers = {}, method = "POST") {
  return new Request("https://portal.test/api/conductor/configuration", { method,
    headers: { Origin: "https://portal.test", "Content-Type": "application/json", Authorization: "Bearer tenant-session", ...headers },
    ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
  });
}
function fetcher(result: unknown = policy, authority: Record<string, unknown> = {}) {
  return vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (String(_url).includes("/authority/")) return Response.json({ ...JSON.parse(String(init?.body)), subject: "actor", observed_at: new Date().toISOString(), ...authority });
    return result instanceof Response ? result : Response.json(result);
  });
}
beforeEach(() => {
  vi.stubEnv("AUTH_URL", "https://portal.test");
  vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL", "https://user.test");
  vi.stubEnv("PORTAL_CONDUCTOR_RELOAD_ENABLED", "true");
  vi.stubEnv("PORTAL_CONDUCTOR_RELOAD_BINDINGS", JSON.stringify([binding]));
  vi.stubEnv(binding.token_env, secret);
});
afterEach(() => { vi.unstubAllEnvs(); });
it("requires a valid session and defaults off without making upstream calls", async () => {
  const call = fetcher();
  for (const value of [null, {}, { ...session, authError: "expired" }]) expect((await conductorReload(request(), value, call)).status).toBe(401);
  vi.stubEnv("PORTAL_CONDUCTOR_RELOAD_ENABLED", "");
  expect((await conductorReload(request(), session, call)).status).toBe(503);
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
  const call = fetcher(); expect((await conductorReload(request(body, headers, method), session, call)).status).toBe(status);
  expect(call).not.toHaveBeenCalled();
});
it.each([
  [], [binding, binding], [{ ...binding, subject: "another" }], [{ ...binding, tenant_id: scope.organization_id }],
  [{ ...binding, organization_id: scope.tenant_id }], [{ ...binding, endpoint: "http://conductor.test" }],
  [{ ...binding, endpoint: "https://user:password@conductor.test" }], [{ ...binding, endpoint: "https://conductor.test/private" }],
  [{ ...binding, endpoint: "https://conductor.test/?q=secret" }], [{ ...binding, token_env: "AUTH_SECRET" }],
].map(bindings => [bindings]))("requires one explicit valid deployment assignment: %j", async bindings => {
  vi.stubEnv("PORTAL_CONDUCTOR_RELOAD_BINDINGS", JSON.stringify(bindings));
  const call = fetcher(); expect((await conductorReload(request(), session, call)).status).toBeGreaterThanOrEqual(400);
  expect(call).not.toHaveBeenCalled();
});
it.each(["", "too short", "newline\ncredential"])("rejects missing or invalid server credential", async token => {
  vi.stubEnv(binding.token_env, token); const call = fetcher();
  expect((await conductorReload(request(), session, call)).status).toBe(503); expect(call).not.toHaveBeenCalled();
});
it.each([{ subject: "other" }, { tenant_id: scope.organization_id }, { organization_id: scope.tenant_id }, { request_id: "replayed" },
  { version: 2 }, { observed_at: "2000-01-01T00:00:00Z" }, { observed_at: "2999-01-01T00:00:00Z" }, { observed_at: null }])("checks current authority before using the Conductor credential: %j", async override => {
  const call = fetcher(policy, override);
  expect((await conductorReload(request(), session, call)).status).toBe(403); expect(call).toHaveBeenCalledTimes(1);
});
it("keeps both credentials isolated and returns only the bounded policy contract", async () => {
  const call = fetcher(); const response = await conductorReload(request(), session, call);
  expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ outcome: "reloaded", configuration: policy }); expect(call).toHaveBeenCalledTimes(2);
  expect(call.mock.calls[0][0]).toBe("https://user.test/api/v1/authority/billing-context");
  expect(call.mock.calls[0][1]?.headers).toEqual({ Authorization: "Bearer tenant-session", "X-Tenant-ID": scope.tenant_id, "Content-Type": "application/json" });
  expect(String(call.mock.calls[1][0])).toBe("https://conductor.test/v1/config/reload");
  expect(call.mock.calls[1][1]?.headers).toEqual({ "X-Conductor-Token": secret, Accept: "application/json" });
  for (const [, init] of call.mock.calls) expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
});
it("checks again after a successful read and denies revoked authority", async () => {
  const call = fetcher(); expect((await conductorReload(request(), session, call)).status).toBe(200);
  call.mockClear(); call.mockImplementation(async () => new Response(null, { status: 403 }));
  const denied = await conductorReload(request(), session, call);
  expect(denied.status).toBe(403); expect(denied.headers.get("cache-control")).toContain("no-store"); expect(call).toHaveBeenCalledTimes(1);
});
it.each([{ schema: "hypermesh.conductor.effective-policy.v1", tiers: {} }, { ...policy, secret }, null, { ...policy, routing: {} }])("rejects incompatible or private upstream data: %j", async value => {
  const response = await conductorReload(request(), session, fetcher(value));
  expect(response.status).toBe(503); expect(await response.text()).not.toContain(secret);
});
it("cancels oversized upstream streams and never returns their body", async () => {
  const cancel = vi.fn(); const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("x".repeat(65537))); }, cancel });
  const response = await conductorReload(request(), session, fetcher(new Response(stream)));
  expect(response.status).toBe(503); expect(cancel).toHaveBeenCalled();
});
it("cancels a stalled upstream stream when the caller disconnects", async () => {
  const cancel = vi.fn(); const controller = new AbortController();
  const call = fetcher(new Response(new ReadableStream({ cancel })));
  const input = new Request(request(), { signal: controller.signal });
  const pending = conductorReload(input, session, call);
  await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(2)); controller.abort();
  expect((await pending).status).toBe(503); expect(cancel).toHaveBeenCalled();
});
it("keeps unexpected upstream failures private", async () => {
  const response = await conductorReload(request(), session, vi.fn(async () => { throw Error(secret); }));
  expect(response.status).toBe(503); expect(await response.text()).not.toContain(secret);
});
it("rejects a credential echoed inside an otherwise valid model field, including JSON escapes", async () => {
  const token = 'private-"quoted"-token'; vi.stubEnv(binding.token_env, token);
  const value = { ...policy, tiers: { cheap: { model: 'model-' + token, recipe_sha256: '', max_output_tokens: 1, max_task_tokens: 0, max_task_output_tokens: 0, context_window_tokens: 0, locality: '', required_capabilities: [] } } };
  const response = await conductorReload(request(), session, fetcher(value));
  expect(response.status).toBe(503); expect(await response.text()).not.toContain("quoted");
});
it("bounds incoming bodies before contacting User", async () => {
  const call = fetcher();
  expect((await conductorReload(request({ ...scope, padding: "x".repeat(4096) }), session, call)).status).toBe(503);
  expect(call).not.toHaveBeenCalled();
});
it("bounds User authority responses before contacting Conductor", async () => {
  const call = vi.fn(async () => new Response("x".repeat(8193)));
  expect((await conductorReload(request(), session, call)).status).toBe(503); expect(call).toHaveBeenCalledTimes(1);
});
it("refuses upstream errors without copying private response text", async () => {
  const response = await conductorReload(request(), session, fetcher(new Response(secret, { status: 500 })));
  expect(response.status).toBe(503); expect(await response.text()).not.toContain(secret);
});


it("read grants cannot authorize reload", async () => {
  vi.stubEnv("PORTAL_CONDUCTOR_RELOAD_BINDINGS", "[]");
  vi.stubEnv("PORTAL_CONDUCTOR_READ_ENABLED", "true");
  vi.stubEnv("PORTAL_CONDUCTOR_READ_BINDINGS", JSON.stringify([binding]));
  const call = fetcher();
  expect((await conductorReload(request(), session, call)).status).toBe(403);
  expect(call).not.toHaveBeenCalled();
});
it("sends one bodyless reload and never forwards browser draft contents", async () => {
  const call = fetcher();
  expect((await conductorReload(request({ ...scope, recipe: {} }), session, call)).status).toBe(400);
  expect(call).not.toHaveBeenCalled();
  await conductorReload(request(), session, call);
  expect(call.mock.calls[1][1]).toMatchObject({ method: "POST", redirect: "error" });
  expect(call.mock.calls[1][1]?.body).toBeUndefined();
  expect(call).toHaveBeenCalledTimes(2);
});
it("reports owner rejection without returning private error text", async () => {
  const call = fetcher(Response.json({ error: "recipe reload rejected; previous revision retained" }, { status: 400 }));
  const response = await conductorReload(request(), session, call);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ outcome: "rejected", error: "Conductor rejected the file; the previous revision was retained." });
  expect(call).toHaveBeenCalledTimes(2);
});
it("reports unknown after a sent mutation loses its response without retrying", async () => {
  const call = fetcher();
  call.mockImplementationOnce(async (_url, init) => Response.json({
    ...JSON.parse(String(init?.body)), subject: "actor", observed_at: new Date().toISOString(),
  })).mockImplementation(async () => { throw Error(secret); });
  const response = await conductorReload(request(), session, call);
  expect((await response.json()).outcome).toBe("unknown");
  expect(call).toHaveBeenCalledTimes(2);
});
it("does not start a mutation after cancellation during authority lookup", async () => {
  const controller = new AbortController();
  const call = fetcher();
  call.mockImplementation(async (_url, init) => {
    controller.abort();
    return Response.json({ ...JSON.parse(String(init?.body)), subject: "actor", observed_at: new Date().toISOString() });
  });
  const response = await conductorReload(new Request(request(), { signal: controller.signal }), session, call);
  expect((await response.json()).outcome).toBe("unavailable");
  expect(call).toHaveBeenCalledTimes(1);
});


it("does not claim revision preservation for an unrecognized upstream 400", async () => {
  const response = await conductorReload(request(), session, fetcher(Response.json({ error: secret }, { status: 400 })));
  expect((await response.json()).outcome).toBe("unknown");
});
