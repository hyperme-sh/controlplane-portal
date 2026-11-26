import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";
import { NextRequest } from "next/server";
vi.mock("@/auth", () => ({
  auth: (handler: (request: unknown) => Promise<Response>) => async () => {
    const result = await handler({auth: {accessToken: "fixture"}});
    result.headers.append("Set-Cookie", "authjs.session-token=renewed; HttpOnly");
    return result;
  },
}));
const request = () => new NextRequest("https://cedar.test/api/enterable-tenants");
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it("returns only authorized tenants with configured logins", async () => {
  vi.stubEnv("NEXT_PUBLIC_TENANT_PICKER", "true");
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
  vi.stubEnv("PORTAL_TENANT_ROUTES", JSON.stringify({
    cedar: {name:"Cedar",url:"https://cedar.test/login"},
    birch: {name:"Birch",url:"https://birch.test/login"},
  }));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({tenants:[{id:"cedar"},{id:"unregistered"}]})));
  const response = await GET(request());
  expect(response.headers.get("Set-Cookie")).toContain("authjs.session-token=renewed");
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(await response.json()).toEqual([{id:"cedar",name:"Cedar",url:"https://cedar.test/login"}]);
});
it("does not query the authority when disabled", async () => {
  vi.stubEnv("NEXT_PUBLIC_TENANT_PICKER", "false");
  const fetch = vi.fn();
  vi.stubGlobal("fetch",fetch);
  expect((await GET(request())).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

it("returns same-origin scope destinations only for tenants the account can enter", async () => {
  vi.stubEnv("NEXT_PUBLIC_TENANT_PICKER", "true");
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
  vi.stubEnv("PORTAL_TENANT_ROUTES", JSON.stringify({
    cedar: {name: "Cedar", switchScope: true},
    birch: {name: "Birch", switchScope: true},
  }));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({tenants: [{id: "cedar"}, {id: "unregistered"}]})));
  const response = await GET(request());
  expect(await response.json()).toEqual([{id: "cedar", name: "Cedar", switchScope: true}]);
});
