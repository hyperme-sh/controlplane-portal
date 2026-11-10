import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hypermeshFetch } from "./portal-fetch";
import { setGatewayAuthSnapshot } from "./edge-openapi";
const snapshot = { mode: "oidc" as const, accessToken: "current", tenantId: "tenant", tokenKind: "tenant_session" as const, apiKey: null };
beforeEach(() => setGatewayAuthSnapshot(snapshot));
afterEach(() => vi.unstubAllGlobals());
it.each([401,403,503])("renews only the rejected current tenant session: %s", async status => {
  const recover = vi.fn();
  window.addEventListener("portal:refresh-tenant", recover);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({detail:"unavailable"}), {status})));
  try {
    await expect(hypermeshFetch("/test")).rejects.toThrow("unavailable");
    expect(recover).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  } finally { window.removeEventListener("portal:refresh-tenant", recover); }
});

it.each(["absent", "rotated", "tenant-changed"])("ignores 401 for %s credentials", async kind => {
  const recover = vi.fn();
  window.addEventListener("portal:reauthenticate", recover);
  if (kind === "absent") setGatewayAuthSnapshot({ ...snapshot, accessToken: null, tokenKind: "none" });
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => {
    if (kind === "rotated") setGatewayAuthSnapshot({ ...snapshot, accessToken: "new" });
    if (kind === "tenant-changed") setGatewayAuthSnapshot({ ...snapshot, tenantId: "other" });
    return new Response("{}", { status: 401 });
  }));
  try { await expect(hypermeshFetch("/test")).rejects.toThrow(); expect(recover).not.toHaveBeenCalled(); }
  finally { window.removeEventListener("portal:reauthenticate", recover); }
});


it("requests issuer recovery only for a rejected issuer credential", async () => {
  setGatewayAuthSnapshot({ ...snapshot, tokenKind: "oidc" });
  const login = vi.fn(), tenant = vi.fn();
  window.addEventListener("portal:reauthenticate", login);
  window.addEventListener("portal:refresh-tenant", tenant);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 401 })));
  try {
    await expect(hypermeshFetch("/test")).rejects.toThrow();
    expect(login).toHaveBeenCalledOnce();
    expect(tenant).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener("portal:reauthenticate", login);
    window.removeEventListener("portal:refresh-tenant", tenant);
  }
});
