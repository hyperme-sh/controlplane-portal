import { afterEach, describe, expect, it, vi } from "vitest";
import {
  exchangeCodeForTokens,
  pkceChallengeS256,
} from "@spanopticon/sdk-auth/keycloakAuth";

describe("keycloakAuth SDK", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("pkceChallengeS256 matches RFC7636 S256 shape (base64url, no padding)", async () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbAAGFCjCHrkhJOtwI";
    const challenge = await pkceChallengeS256(verifier);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(challenge).not.toContain("=");
  });

  it("exchangeCodeForTokens posts code_verifier to token endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: "at", token_type: "Bearer" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await exchangeCodeForTokens({
      tokenEndpoint: "http://kc/realms/x/protocol/openid-connect/token",
      clientId: "client",
      redirectUri: "http://app/cb",
      code: "auth-code",
      codeVerifier: "verifier-xyz",
    });

    expect(result.access_token).toBe("at");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("token");
    expect(init.method).toBe("POST");
    const raw = init.body;
    const body =
      raw instanceof URLSearchParams ? raw.toString() : String(raw ?? "");
    expect(body).toContain("grant_type=authorization_code");
    expect(body).toContain("code_verifier=verifier-xyz");
    expect(body).toContain("code=auth-code");
  });
});
