import { afterEach, expect, it, vi } from "vitest";
import { maintainOidcToken, resetOidcTokenLifecycleForTests } from "./oidc-token-lifecycle";
import { withSessionCookiePolicy } from "./session-cookie-policy";
import { withoutSessionCookies } from "./session-cookie-response";

afterEach(() => { resetOidcTokenLifecycleForTests(); vi.unstubAllGlobals(); });

it("only the refresh owner can write a renewable cookie, regardless of response order", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: "fresh", refresh_token: "successor", expires_in: 300 }))));
  const old = { accessToken: "old", refreshToken: "old-refresh", accessTokenExpiresAt: Date.now() - 1 };
  const handler = withSessionCookiePolicy(async () => {
    const token = await maintainOidcToken(old, null, { issuer: "https://id.fixture", clientId: "portal" });
    const headers = new Headers();
    headers.append("set-cookie", `__Secure-authjs.session-token.0=${token.refreshToken ?? "access-only"}; Secure; HttpOnly`);
    headers.append("set-cookie", "__Secure-authjs.session-token.1=chunk; Secure; HttpOnly");
    headers.append("set-cookie", "authjs.csrf-token=csrf; HttpOnly");
    return new Response(JSON.stringify({ accessToken: token.accessToken }), { headers });
  });
  const [owner, waiter] = await Promise.all([handler(), handler()]);
  expect(owner.headers.getSetCookie().some(c => c.includes("successor"))).toBe(true);
  expect(waiter.headers.getSetCookie()).toEqual(["authjs.csrf-token=csrf; HttpOnly"]);
  expect(await waiter.json()).toEqual({ accessToken: "fresh" });
  const stale = await handler();
  expect(stale.headers.getSetCookie()).toEqual(["authjs.csrf-token=csrf; HttpOnly"]);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("verification responses preserve redirects and unrelated cookies", () => {
  const headers = new Headers({ Location: "/dashboard" });
  headers.append("set-cookie", "authjs.session-token=old; HttpOnly");
  headers.append("set-cookie", "other=value; HttpOnly");
  const response = withoutSessionCookies(new Response(null, { status: 307, headers }));
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe("/dashboard");
  expect(response.headers.getSetCookie()).toEqual(["other=value; HttpOnly"]);
});
