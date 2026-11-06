import { describe, expect, it } from "vitest";
import { ACCESS_TOKEN_REFRESH_LEAD_MS, accessTokenExpiresAtFromToken, nextAccessTokenRefreshDelay } from "./access-token-refresh";

describe("access token refresh schedule", () => {
  it("renews 60s before each 300s expiry and again for the following lifetimes", () => {
    const lifetime = 300_000;
    let expiresAt = lifetime;
    const renewals: number[] = [];
    for (let cycle = 0; cycle < 3; cycle += 1) {
      expect(nextAccessTokenRefreshDelay(expiresAt, expiresAt - ACCESS_TOKEN_REFRESH_LEAD_MS - 1)).toBe(1);
      const due = expiresAt - ACCESS_TOKEN_REFRESH_LEAD_MS;
      expect(nextAccessTokenRefreshDelay(expiresAt, due)).toBe(0);
      renewals.push(due);
      expiresAt = due + lifetime;
    }
    expect(renewals).toEqual([240_000, 480_000, 720_000]);
  });

  it("reads only a finite expiry from the server token", () => {
    expect(accessTokenExpiresAtFromToken({ accessTokenExpiresAt: 300_000 })).toBe(300_000);
    expect(accessTokenExpiresAtFromToken({})).toBeUndefined();
    expect(accessTokenExpiresAtFromToken({ accessTokenExpiresAt: Number.NaN })).toBeUndefined();
  });
});
