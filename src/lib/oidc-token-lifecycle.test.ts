import { afterEach, describe, expect, it, vi } from "vitest";
import { maintainOidcToken, resetOidcTokenLifecycleForTests } from "./oidc-token-lifecycle";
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
    expect(stale).toMatchObject({ accessToken: "fresh", refreshToken: "rotated" });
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
