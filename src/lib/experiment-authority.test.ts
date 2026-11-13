// @vitest-environment node
import { test, expect } from "vitest";
import { experimentPrincipal } from "./experiment-authority";
const tenant = "12345678-1234-4234-8234-123456789abc", foreign = "22345678-1234-4234-8234-123456789abc";
const base = { tenant, defaultTenant: tenant, cookies: "", userOrigin: "https://user.example.test" };
const native = () => ({ accountSubject: "account", accessToken: "native-private-token", accessTokenExpiresAt: Date.now() + 60000, expires: new Date(Date.now() + 60000).toISOString() });
test("anonymous state has only the deployment default and invalid cookies never become anonymous", async () => {
  expect(await experimentPrincipal({ ...base, session: null })).toBeNull();
  await expect(experimentPrincipal({ ...base, tenant: foreign, session: null })).rejects.toThrow();
  for (const selected of [tenant, foreign]) {
    await expect(experimentPrincipal({ ...base, tenant: selected, cookies: "__Secure-authjs.session-token=stale", session: null })).rejects.toThrow("Verified session unavailable");
  }
});
test("native authority checks membership per request and never forwards caller tenant authority", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async (url, init) => {
    calls++; expect(url).toBe("https://user.example.test/api/v1/authority/contexts");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer native-private-token");
    expect(new Headers(init?.headers).has("x-tenant-id")).toBe(false);
    expect(init?.redirect).toBe("error");
    return Response.json({ tenants: [{ id: tenant }] });
  };
  expect(await experimentPrincipal({ ...base, session: native() }, fetcher)).toBe("account");
  await expect(experimentPrincipal({ ...base, tenant: foreign, session: native() }, fetcher)).rejects.toThrow();
  expect(calls).toBe(2);
});
test("failed, expired, malformed or redirected authority is never accepted", async () => {
  for (const session of [{ ...native(), authError: "RefreshUnavailable" }, { ...native(), accessTokenExpiresAt: 1 }]) {
    await expect(experimentPrincipal({ ...base, session }, async () => { throw Error("must not call"); })).rejects.toThrow();
  }
  for (const response of [new Response(null, { status: 302 }), Response.json({ tenants: [{ id: tenant }, { id: "bad" }] }), Response.json({ tenants: [] })])
    await expect(experimentPrincipal({ ...base, session: native() }, async () => response)).rejects.toThrow();
});
