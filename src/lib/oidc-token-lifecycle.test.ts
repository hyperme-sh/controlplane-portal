import { afterEach, describe, expect, it, vi } from "vitest";
import { type OidcToken, maintainOidcToken, resetOidcTokenLifecycleForTests } from "./oidc-token-lifecycle";
const config = { issuer: "https://auth.example/realms/test", clientId: "portal" };
const expired = () => ({ sub: "owner", accessToken: "old", refreshToken: "refresh", accessTokenExpiresAt: Date.now() - 1 });
afterEach(() => { resetOidcTokenLifecycleForTests(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe("OIDC access token lifecycle", () => {
  it.each([429, 503, "network"])("keeps a usable token during %s until its actual expiry, including backoff", async failure => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const fetch = vi.fn();
    if (typeof failure === "string") fetch.mockRejectedValue(new Error("offline"));
    else fetch.mockResolvedValue(new Response("unavailable", { status: failure }));
    vi.stubGlobal("fetch", fetch);
    const token = { ...expired(), accessTokenExpiresAt: now + 20_000 };
    const delayed = await maintainOidcToken(token, null, config);
    expect(delayed.accessToken).toBe("old");
    expect(delayed.authError).toBe("RefreshUnavailable");
    now += 19_999;
    expect((await maintainOidcToken(delayed, null, config)).accessToken).toBe("old");
    now += 1;
    const expiredDuringBackoff = await maintainOidcToken(delayed, null, config);
    expect(expiredDuringBackoff.accessToken).toBeUndefined();
    expect(expiredDuringBackoff.refreshToken).toBe("refresh");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("backs off temporary outages and retries with the retained refresh credential", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "recovered", expires_in: 300 })));
    vi.stubGlobal("fetch", fetch);
    const unavailable = await maintainOidcToken(expired(), null, config);
    expect(unavailable.authError).toBe("RefreshUnavailable");
    expect(unavailable.refreshToken).toBe("refresh");
    await maintainOidcToken(unavailable, null, config);
    expect(fetch).toHaveBeenCalledTimes(1);
    const recovered = await maintainOidcToken({ ...unavailable, retryAfter: Date.now() - 1 }, null, config);
    expect(recovered.accessToken).toBe("recovered");
    expect(recovered.authError).toBeUndefined();
  });
  it("retains a fresh provider token and expiry without refreshing", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const result = await maintainOidcToken({ sub: "owner" }, {
      provider: "keycloak", providerAccountId: "owner", type: "oidc",
      access_token: "new", refresh_token: "refresh", expires_at: Date.now() / 1000 + 300,
    }, config);
    expect(result.accessToken).toBe("new");
    expect(result.authError).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("refreshes expired tokens and retains rotated refresh tokens", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: "fresh", refresh_token: "rotated", expires_in: 300 })));
    vi.stubGlobal("fetch", fetch);
    const result = await maintainOidcToken(expired(), null, config);
    expect(result).toMatchObject({ sub: "owner", accessToken: "fresh", refreshToken: "rotated" });
    expect(result.accessTokenExpiresAt).toBeGreaterThan(Date.now());
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://auth.example/realms/test/protocol/openid-connect/token");
    expect(init.body.get("grant_type")).toBe("refresh_token");
    expect(init.body.get("refresh_token")).toBe("refresh");
    expect(init.body.has("client_secret")).toBe(false);
  });
  it("refreshes before each 300s expiry, rotates the refresh token, and dedupes the in-flight call", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const fetch = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
      const n = fetch.mock.calls.length;
      const sent = init.body instanceof URLSearchParams ? init.body.get("refresh_token") : "";
      return new Response(JSON.stringify({ access_token: `access-${n}`, refresh_token: `refresh-${n}`, expires_in: 300, sent }));
    });
    vi.stubGlobal("fetch", fetch);
    let token: OidcToken = { sub: "owner", accessToken: "access-0", refreshToken: "refresh-0", accessTokenExpiresAt: 300_000 };
    vi.setSystemTime(239_999);
    token = await maintainOidcToken(token, null, config);
    expect(fetch).not.toHaveBeenCalled();
    expect(token.accessToken).toBe("access-0");
    vi.setSystemTime(240_000);
    token = await maintainOidcToken(token, null, config);
    expect(token).toMatchObject({ accessToken: "access-1", refreshToken: "refresh-1", accessTokenExpiresAt: 540_000 });
    expect(fetch.mock.calls[0][1].body.get("refresh_token")).toBe("refresh-0");
    vi.setSystemTime(479_999);
    token = await maintainOidcToken(token, null, config);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(480_000);
    const [first, second] = await Promise.all([
      maintainOidcToken(token, null, config),
      maintainOidcToken(token, null, config),
    ]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(second).toEqual({ ...first, refreshToken: undefined });
    expect(first).toMatchObject({ accessToken: "access-2", refreshToken: "refresh-2", accessTokenExpiresAt: 780_000 });
    expect(fetch.mock.calls[1][1].body.get("refresh_token")).toBe("refresh-1");
    vi.setSystemTime(720_000);
    const third = await maintainOidcToken(first, null, config);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(third).toMatchObject({ accessToken: "access-3", refreshToken: "refresh-3", accessTokenExpiresAt: 1_020_000 });
    expect(fetch.mock.calls[2][1].body.get("refresh_token")).toBe("refresh-2");
    expect(third.authError).toBeUndefined();
  });
  it("renews short-lived tokens when the refresh credential does not rotate", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    let generation = 0;
    const fetch = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ access_token: `access-${++generation}`, expires_in: 30 })));
    vi.stubGlobal("fetch", fetch);
    const first = await maintainOidcToken(expired(), null, config);
    vi.setSystemTime(24_000);
    const renewed = await maintainOidcToken(first, null, config);
    expect(renewed.accessToken).toBe("access-2");
    expect(fetch).toHaveBeenCalledTimes(2);
    // An older cookie can replay only while the cached access token is valid.
    vi.setSystemTime(55_000);
    const afterExpiry = await maintainOidcToken(expired(), null, config);
    expect(afterExpiry.accessToken).toBe("access-3");
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it.each([30, 60])("refreshes %s-second credentials only in their proportional lead window", async seconds => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const fetch = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ access_token: "fresh", refresh_token: "next", expires_in: seconds })));
    vi.stubGlobal("fetch", fetch);
    const token = await maintainOidcToken(expired(), null, config);
    expect(token.accessTokenRefreshAt).toBe(1_000_000 + seconds * 800);
    vi.setSystemTime(1_000_000 + seconds * 800 - 1);
    await maintainOidcToken(token, null, config);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(1_000_000 + seconds * 800);
    await maintainOidcToken(token, null, config);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("cancels an overdue eviction timer before caching the same refresh key again", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify({ access_token: "fresh", expires_in: 300 }))));
    await maintainOidcToken(expired(), null, config);
    vi.setSystemTime(61_000);
    await maintainOidcToken(expired(), null, config);
    expect(vi.getTimerCount()).toBe(1);
  });
  it("expires cached credentials without another request for the old cookie", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: "fresh", expires_in: 300 }))));
    const before = vi.getTimerCount();
    await maintainOidcToken(expired(), null, config);
    expect(vi.getTimerCount()).toBe(before + 1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(vi.getTimerCount()).toBe(before);
  });
  it("deduplicates concurrent refreshes", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: "fresh", expires_in: 300 })));
    vi.stubGlobal("fetch", fetch);
    const results = await Promise.all([maintainOidcToken(expired(), null, config), maintainOidcToken(expired(), null, config)]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(results[0]).toEqual(results[1]);
    expect(results[0].refreshToken).toBe("refresh");
  });
  it("replays a rotated refresh for a stale concurrent cookie without extending expiry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "fresh", refresh_token: "rotated", expires_in: 300 })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }));
    vi.stubGlobal("fetch", fetch);
    const first = await maintainOidcToken(expired(), null, config);
    const stale = await maintainOidcToken(expired(), null, config);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(stale).toMatchObject({ accessToken: "fresh" });
    expect(stale.refreshToken).toBeUndefined();
    const cannotRenew = await maintainOidcToken({ ...stale, accessTokenRefreshAt: Date.now() }, null, config);
    expect(cannotRenew.authError).toBe("SignInRequired");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(stale.authError).toBeUndefined();
    expect(stale.accessTokenExpiresAt).toBe(first.accessTokenExpiresAt);
    vi.setSystemTime(new Date("2026-01-01T00:01:01Z"));
    const expiredReplay = await maintainOidcToken(expired(), null, config);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(expiredReplay.authError).toBe("SignInRequired");
    expect(expiredReplay.accessToken).toBeUndefined();
    expect(expiredReplay.refreshToken).toBeUndefined();
  });
  it.each([new Response("denied", { status: 400 }), new Response("{}")])("requires sign-in after rejected or malformed refresh", async response => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    const result = await maintainOidcToken(expired(), null, config);
    expect(result.authError).toBe("SignInRequired");
    expect(result.accessToken).toBeUndefined();
    expect(result.refreshToken).toBeUndefined();
  });
  it("invalidates old sessions without refresh metadata", async () => {
    const result = await maintainOidcToken({ accessToken: "legacy" }, null, config);
    expect(result.authError).toBe("SignInRequired");
    expect(result.accessToken).toBeUndefined();
  });
  it("fails safely on network errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("private transport details")));
    const result = await maintainOidcToken(expired(), null, config);
    expect(result.authError).toBe("RefreshUnavailable");
    expect(result.refreshToken).toBe("refresh");
    expect(result.accessToken).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("private transport details");
  });
});
