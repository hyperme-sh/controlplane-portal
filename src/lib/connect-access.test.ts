import { beforeEach, expect, it, vi } from "vitest";
import { connectAccessRequest, connectScope, endConnectIssuerSession } from "./connect-access";
const state = vi.hoisted(() => ({ mode: "oidc", tokenKind: "tenant_session", tenantId: "tenant", accessToken: "private-tenant" }));
vi.mock("@/lib/edge-openapi", () => ({ getEdgeAuthSnapshot: () => ({ ...state }) }));
vi.mock("@/lib/service-urls", () => ({ getPaymentServiceBaseUrl: () => "https://payment.test" }));
beforeEach(() => { state.tenantId = "tenant"; vi.unstubAllGlobals(); });
it("sends credentials separately without browser-controlled MFA facts or caching", async () => {
 const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ client_secret: "secret" }) }); vi.stubGlobal("fetch", fetch);
 await connectAccessRequest(connectScope("tenant", "private-original"), "account-session", { purpose: "maintenance" });
 expect(fetch.mock.calls[0][1]).toMatchObject({ cache: "no-store", redirect: "error", headers: { Authorization: "Bearer private-tenant", "X-Auth-Session-Token": "private-original" }, body: '{"purpose":"maintenance"}' });
});
it("discards a delayed secret after tenant switch", async () => {
 let resolve!: (v: unknown) => void;
 vi.stubGlobal("fetch", () => new Promise(r => { resolve = r; }));
 const result = connectAccessRequest(connectScope("tenant", "private-original"), "account-session", { purpose: "onboarding" });
 state.tenantId = "other"; resolve({ ok: true, json: vi.fn() });
 await expect(result).rejects.toThrow("session changed");
});
it("does not surface private provider errors", async () => {
 vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, headers: new Headers(), status: 503, json: async () => ({ error: "secret-provider-error" }) }));
 await expect(connectAccessRequest(connectScope("tenant", "private-original"), "access-status")).rejects.toThrow("Payout access is unavailable");
});

it("reserves short cancellation for status and the full server budget for logout", async () => {
 const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }); vi.stubGlobal("fetch", fetch);
 const timeout = vi.spyOn(AbortSignal, "timeout");
 const scope = connectScope("tenant", "private-original");
 await connectAccessRequest(scope, "account-session", {purpose:"maintenance"});
 await connectAccessRequest(scope, "access-status");
 await connectAccessRequest(scope, "access-session/end");
 await endConnectIssuerSession("private-original");
 expect(fetch.mock.calls[0][1].signal).toBeUndefined();
 expect(fetch.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal);
 expect(timeout).toHaveBeenNthCalledWith(1, 5_000);
 expect(timeout).toHaveBeenNthCalledWith(2, 20_000);
 expect(timeout).toHaveBeenNthCalledWith(3, 20_000);
});

it("ends the issuer session without a tenant bearer", async () => {
 const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ended: true }) }); vi.stubGlobal("fetch", fetch);
 await endConnectIssuerSession("private-original");
 expect(fetch.mock.calls[0][0]).toBe("https://payment.test/api/v1/payments/connect/access-session/end");
 expect(fetch.mock.calls[0][1].headers).toEqual({ "X-Auth-Session-Token": "private-original", "Content-Type": "application/json" });
 expect(fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
 await endConnectIssuerSession("private-original", { tenant: "tenant", bearer: "private-tenant" });
 expect(fetch.mock.calls[1][1].headers).toMatchObject({ Authorization: "Bearer private-tenant", "X-Tenant-ID": "tenant", "X-Auth-Session-Token": "private-original" });
});
