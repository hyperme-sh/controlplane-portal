import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loginContexts } from "./login-contexts";

const tenant = "00000000-0000-0000-0000-000000000001";
const contexts = (tenants: unknown[]) => new Response(JSON.stringify({ tenants }), {
  status: 200, headers: { "Content-Type": "application/json" },
});
const fetcher = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", tenant);
  vi.stubGlobal("fetch", fetcher);
  fetcher.mockReset();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("first-login context discovery", () => {
  it("provisions only after empty successful discovery and then rereads current contexts", async () => {
    const signal = new AbortController().signal;
    const result = contexts([{ id: tenant, network_admin: false }]);
    fetcher.mockResolvedValueOnce(contexts([]))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(result);
    expect(await loginContexts("verified-issuer-token", signal)).toBe(result);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls.map(([url]) => String(url).split("/authority/")[1]))
      .toEqual(["contexts", "login-tenant", "contexts"]);
    const [, options] = fetcher.mock.calls[1];
    expect(options).toEqual({ method: "POST", headers: { Authorization: "Bearer verified-issuer-token" },
      signal, cache: "no-store", credentials: "omit", redirect: "error" });
    expect(options?.body).toBeUndefined();
    expect(await result.json()).toEqual({ tenants: [{ id: tenant, network_admin: false }] });
  });

  it("preserves an existing destination without attempting another enrollment", async () => {
    const current = contexts([{ id: "other-existing-tenant", network_admin: false }]);
    fetcher.mockResolvedValueOnce(current);
    expect(await loginContexts("issuer")).toBe(current);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(["", "not-a-tenant"]) ("does not provision without a valid deployment landing (%s)", async landing => {
    vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", landing);
    const current = contexts([]);
    fetcher.mockResolvedValueOnce(current);
    expect(await loginContexts("issuer")).toBe(current);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 503])("does not provision after discovery refusal or outage %s", async status => {
    const current = new Response(null, { status });
    fetcher.mockResolvedValueOnce(current);
    expect(await loginContexts("issuer")).toBe(current);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 409, 503])("preserves provisioning refusal %s without rediscovery", async status => {
    const denied = new Response(null, { status });
    fetcher.mockResolvedValueOnce(contexts([])).mockResolvedValueOnce(denied);
    expect(await loginContexts("issuer")).toBe(denied);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("does not interpret another successful response as the provisioning contract", async () => {
    fetcher.mockResolvedValueOnce(contexts([])).mockResolvedValueOnce(contexts([{ id: tenant }]));
    await expect(loginContexts("issuer")).rejects.toThrow("Unexpected login provisioning response");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("does not turn malformed discovery into permission to provision", async () => {
    fetcher.mockResolvedValueOnce(new Response("not-json", { status: 200 }));
    await expect(loginContexts("issuer")).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("keeps cancellation without starting provisioning", async () => {
    fetcher.mockRejectedValueOnce(new DOMException("Aborted", "AbortError"));
    const controller = new AbortController(); controller.abort();
    await expect(loginContexts("issuer", controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

it('marked sessions include same-origin cookies and never provision a missing fixture',async()=>{
  const response=contexts([]);fetcher.mockResolvedValueOnce(response);
  expect(await loginContexts('issuer',undefined,{run:'original'})).toBe(response);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0][0])).toMatch(/^\/api\/internal\/nightly-api\?path=/);
  expect(fetcher.mock.calls[0][1]?.credentials).toBe('same-origin');
});
