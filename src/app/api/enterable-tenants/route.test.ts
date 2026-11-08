import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";
vi.mock("@/auth", () => ({ auth: async () => ({ accessToken: "fixture" }) }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it("returns only authorized tenants with configured logins", async () => {
  vi.stubEnv("NEXT_PUBLIC_TENANT_PICKER", "true");
  vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
  vi.stubEnv("PORTAL_TENANT_ROUTES", JSON.stringify({
    cedar: {name:"Cedar",url:"https://cedar.test/login"},
    birch: {name:"Birch",url:"https://birch.test/login"},
  }));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({tenants:[{id:"cedar"},{id:"unregistered"}]})));
  const response = await GET();
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(await response.json()).toEqual([{id:"cedar",name:"Cedar",url:"https://cedar.test/login"}]);
});
it("does not query the authority when disabled", async () => {
  vi.stubEnv("NEXT_PUBLIC_TENANT_PICKER", "false");
  const fetch = vi.fn();
  vi.stubGlobal("fetch",fetch);
  expect((await GET()).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});
