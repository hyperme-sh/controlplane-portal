import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readAssignedConductor, readAssignedModels, validateAssignedRecipe, previewAssignedRecipe } from "./conductor-client";
import { getEdgeAuthSnapshot } from "./edge-openapi";
import { routingClasses } from "./conductor-effective";
vi.mock("./edge-openapi", () => ({ getEdgeAuthSnapshot: vi.fn() }));
const auth = { accessToken: "tenant-session", mode: "oidc" as const, apiKey: null, tokenKind: "tenant_session" as const, tenantId: "tenant", organizationId: "org" };
const policy = { schema: "hypermesh.conductor.effective-policy.v1", tiers: {}, routing: {
  default_class: "parse", class_tiers: Object.fromEntries(routingClasses.map(name => [name, "cheap"])), escalate_when_peak_tokens_above: {},
} };
beforeEach(() => vi.mocked(getEdgeAuthSnapshot).mockReturnValue(auth));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it("sends only tenant authority and scope to the same-origin Portal route", async () => {
  const call = vi.fn(async () => Response.json(policy)); vi.stubGlobal("fetch", call);
  const signal = new AbortController().signal;
  expect(await readAssignedConductor(signal)).toEqual(policy);
  expect(call).toHaveBeenCalledWith("/api/conductor/configuration", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer tenant-session" },
    body: JSON.stringify({ tenant_id: "tenant", organization_id: "org" }), credentials: "same-origin", cache: "no-store", redirect: "error", signal,
  });
});
it("refuses account-only sessions before fetching", async () => {
  vi.mocked(getEdgeAuthSnapshot).mockReturnValue({ ...auth, tokenKind: "oidc" });
  const call = vi.fn(); vi.stubGlobal("fetch", call);
  await expect(readAssignedConductor(new AbortController().signal)).rejects.toThrow(); expect(call).not.toHaveBeenCalled();
});
it.each([{ accessToken: "renewed" }, { tenantId: "other" }, { organizationId: "other" }, { tokenKind: "oidc" as const }])("discards a result after authority changes: %j", async change => {
  vi.stubGlobal("fetch", vi.fn(async () => { vi.mocked(getEdgeAuthSnapshot).mockReturnValue({ ...auth, ...change }); return Response.json(policy); }));
  await expect(readAssignedConductor(new AbortController().signal)).rejects.toThrow("authority changed");
});
it("does not expose upstream error messages", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("server-private", { status: 403 })));
  await expect(readAssignedConductor(new AbortController().signal)).rejects.toThrow("Could not read assigned");
});
it("bounds the response and cancels its stream", async () => {
  const cancel = vi.fn(); vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("x".repeat(65537))); }, cancel }))));
  await expect(readAssignedConductor(new AbortController().signal)).rejects.toThrow(); expect(cancel).toHaveBeenCalled();
});

it("requests the models view without introducing destination input", async () => {
  const models = { schema: "hypermesh.conductor.models.v1", tiers: {} };
  const call = vi.fn(async () => Response.json(models)); vi.stubGlobal("fetch", call);
  expect(await readAssignedModels(new AbortController().signal)).toEqual(models);
  expect(call).toHaveBeenCalledWith("/api/conductor/configuration", expect.objectContaining({ body: JSON.stringify({ tenant_id: "tenant", organization_id: "org", view: "models" }) }));
});

it("sends a bounded recipe only to the assigned validation view", async () => {
 const result = { schema: "hypermesh.conductor.recipe-validation.v1", valid: true, field: "" };
 const call = vi.fn(async () => Response.json(result)); vi.stubGlobal("fetch", call);
 expect(await validateAssignedRecipe(new AbortController().signal, "{}" )).toEqual(result);
 expect(call).toHaveBeenCalledWith("/api/conductor/configuration", expect.objectContaining({ body: JSON.stringify({ tenant_id: "tenant", organization_id: "org", view: "validate", recipe: "{}" }) }));
 call.mockClear();
 expect(() => validateAssignedRecipe(new AbortController().signal, "€".repeat(22000))).toThrow();
 expect(call).not.toHaveBeenCalled();
});

it('sends preview only through the scoped Portal route and rejects changed authority', async () => {
  const result = { schema: 'hypermesh.conductor.recipe-preview.v1', scope: 'new-task-before-review', admitted: false,
    recipe_sha256: 'a'.repeat(64), tier: 'cheap', counted_input_tokens: 10, candidates: 1, input_reservation_tokens: 10,
    output_reservation_tokens: 8, effective_context_window_tokens: 32, context_headroom_tokens: 14,
    remaining_task_tokens: 22, remaining_task_output_tokens: null };
  const call = vi.fn<typeof fetch>(async () => Response.json(result)); vi.stubGlobal('fetch', call);
  expect(await previewAssignedRecipe(new AbortController().signal, '{}', 'cheap', 'input')).toEqual(result);
  expect(JSON.parse(String(call.mock.calls[0]?.[1]?.body))).toEqual({ tenant_id: 'tenant', organization_id: 'org', view: 'preview', recipe: '{}', tier: 'cheap', text: 'input' });
  call.mockImplementation(async () => { vi.mocked(getEdgeAuthSnapshot).mockReturnValue({ ...auth, organizationId: 'other' }); return Response.json(result); });
  await expect(previewAssignedRecipe(new AbortController().signal, '{}', 'cheap', 'input')).rejects.toThrow('authority changed');
});
it('accepts a bounded preview refusal but never treats validation success as an allowance', async () => {
  const refusal = { schema: 'hypermesh.conductor.recipe-validation.v1', valid: false, field: 'cheap-output' };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(refusal)));
  expect(await previewAssignedRecipe(new AbortController().signal, '{}', 'cheap', 'input')).toEqual(refusal);
  for (const value of [{ ...refusal, valid: true, field: '' }, { ...refusal, field: 'private-message' }, { ...refusal, raw: 'private-message' }]) {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(value)));
    await expect(previewAssignedRecipe(new AbortController().signal, '{}', 'cheap', 'input')).rejects.toThrow();
  }
});
