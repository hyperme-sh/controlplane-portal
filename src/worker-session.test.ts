import { afterEach, expect, it, vi } from "vitest";
import type { OidcToken } from "./lib/oidc-token-lifecycle";

type WorkerAuth = {
  secret: string;
  callbacks: {
    jwt(input: { token: OidcToken }): Promise<OidcToken>;
    session(input: { session: object; token: OidcToken }): Promise<object>;
  };
};

const { capture, provider } = vi.hoisted(() => ({
  capture: vi.fn<(configure: () => WorkerAuth) => void>(),
  provider: vi.fn(),
}));
vi.mock("next-auth", () => ({
  default: (configure: () => WorkerAuth) => { capture(configure); return {}; },
}));
vi.mock("next-auth/providers/keycloak", () => ({ default: provider }));

afterEach(async () => {
  (await import("./lib/oidc-token-lifecycle")).resetOidcTokenLifecycleForTests();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.resetModules();
});

it("refreshes a returning account with the same Worker bindings used for sign-in", async () => {
  vi.stubEnv("PORTAL_RUNTIME", "worker");
  vi.stubEnv("portal_auth", "synthetic-worker-binding");
  vi.stubEnv("portal_keycloak", undefined);
  vi.stubEnv("AUTH_KEYCLOAK_ISSUER", undefined);
  await import("./auth");
  const configure = capture.mock.calls[0][0];
  const issuer = "https://issuer.example.invalid/realms/controlplane";
  vi.stubEnv("AUTH_KEYCLOAK_ISSUER", issuer);
  vi.stubEnv("AUTH_KEYCLOAK_ID", "controlplane-frontend");
  const config = configure();
  expect(config.secret).toBe("synthetic-worker-binding");
  expect(provider).toHaveBeenCalledWith(expect.objectContaining({
    issuer, clientId: "controlplane-frontend",
    authorization: issuer + "/protocol/openid-connect/auth",
  }));

  // A later request's configuration must not change an outstanding refresh.
  vi.stubEnv("AUTH_KEYCLOAK_ID", "another-client");
  const subject = "fixture-account";
  const claims = Buffer.from(JSON.stringify({ sub: subject })).toString("base64url");
  const access = `fixture.${claims}.fixture`;
  const exchange = vi.fn().mockResolvedValue(Response.json({ access_token: access, expires_in: 300 }));
  vi.stubGlobal("fetch", exchange);
  const token = await config.callbacks.jwt({ token: {
    accountSubject: subject, refreshToken: "fixture-refresh", accessTokenExpiresAt: 0,
  } });
  expect(exchange).toHaveBeenCalledExactlyOnceWith(issuer + "/protocol/openid-connect/token", expect.anything());
  expect(exchange.mock.calls[0][1].body.get("client_id")).toBe("controlplane-frontend");
  const session = await config.callbacks.session({ session: {}, token });
  expect(session).toMatchObject({ accountSubject: subject, accessToken: access });
  expect(session).not.toHaveProperty("refreshToken");
});
