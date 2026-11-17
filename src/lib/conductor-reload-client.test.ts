import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { reloadAssignedConductor } from "./conductor-reload-client";
import { getEdgeAuthSnapshot } from "./edge-openapi";
vi.mock("./edge-openapi", () => ({ getEdgeAuthSnapshot: vi.fn() }));
const auth = { accessToken: "tenant-session", mode: "oidc" as const, apiKey: null, tokenKind: "tenant_session" as const, tenantId: "tenant", organizationId: "org" };
const success = { outcome: "reloaded", configuration: { schema: "hypermesh.conductor.effective.v1", tiers: {} } };
beforeEach(() => vi.mocked(getEdgeAuthSnapshot).mockReturnValue(auth));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it("sends one scoped same-origin mutation and validates the returned configuration", async () => {
  const call = vi.fn(async () => Response.json(success)); vi.stubGlobal("fetch", call);
  const signal = new AbortController().signal;
  expect(await reloadAssignedConductor(signal)).toEqual(success);
  expect(call).toHaveBeenCalledExactlyOnceWith("/api/conductor/reload", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer tenant-session" },
    body: JSON.stringify({ tenant_id: "tenant", organization_id: "org" }),
    credentials: "same-origin", cache: "no-store", redirect: "error", signal,
  });
});
it("refuses account-only or already aborted actions before fetching", async () => {
  const call = vi.fn(); vi.stubGlobal("fetch", call);
  vi.mocked(getEdgeAuthSnapshot).mockReturnValue({ ...auth, tokenKind: "oidc" });
  expect(await reloadAssignedConductor(new AbortController().signal)).toEqual({ outcome: "unavailable" });
  vi.mocked(getEdgeAuthSnapshot).mockReturnValue(auth);
  expect(await reloadAssignedConductor(AbortSignal.abort())).toEqual({ outcome: "unavailable" });
  expect(call).not.toHaveBeenCalled();
});
it.each([{ accessToken: "changed" }, { tenantId: "other" }, { organizationId: "other" }, { tokenKind: "oidc" as const }])("discards stale authority results: %j", async change => {
  vi.stubGlobal("fetch", vi.fn(async () => {
    vi.mocked(getEdgeAuthSnapshot).mockReturnValue({ ...auth, ...change });
    return Response.json(success);
  }));
  expect(await reloadAssignedConductor(new AbortController().signal)).toEqual({ outcome: "unknown" });
});
it.each([
  [400, { outcome: "rejected", error: "private" }, "rejected"],
  [403, { outcome: "unavailable", error: "private" }, "unavailable"],
  [500, { outcome: "unknown", error: "private" }, "unknown"],
  [200, { outcome: "reloaded", configuration: {} }, "unknown"],
  [200, { outcome: "rejected" }, "unknown"],
])("normalizes status %s without copying private errors", async (status, body, outcome) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status: Number(status) })));
  expect(await reloadAssignedConductor(new AbortController().signal)).toEqual({ outcome });
});
it("does not retry a transport failure", async () => {
  const call = vi.fn(async () => { throw Error("private"); }); vi.stubGlobal("fetch", call);
  expect(await reloadAssignedConductor(new AbortController().signal)).toEqual({ outcome: "unknown" });
  expect(call).toHaveBeenCalledTimes(1);
});
it("cancels an oversized response and reports uncertainty", async () => {
  const cancel = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode("x".repeat(65537))); }, cancel,
  }))));
  expect(await reloadAssignedConductor(new AbortController().signal)).toEqual({ outcome: "unknown" });
  expect(cancel).toHaveBeenCalled();
});
