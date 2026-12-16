import { afterEach, describe, expect, it, vi } from "vitest";

const { provider } = vi.hoisted(() => ({ provider: vi.fn() }));
vi.mock("./lib/portal-secret", () => ({ portalSecret: (name: string) => name === "portal_auth" ? "test-signing-key" : process.env.TEST_PROVIDER_SECRET }));
vi.mock("next-auth/providers/keycloak", () => ({ default: provider }));
vi.mock("next-auth", () => ({ default: (configure: () => object) => { configure(); return {}; }, customFetch: Symbol("customFetch") }));

afterEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  provider.mockClear();
});

describe("Keycloak token endpoint client authentication", () => {
  it.each([
    [undefined, "none"],
    ["", "none"],
    ["unit-confidential-client", "client_secret_basic"],
  ])("selects the token authentication method for secret %s", async (secret, method) => {
    vi.stubEnv("TEST_PROVIDER_SECRET", secret);
    await import("./auth");
    expect(provider).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      clientSecret: secret ?? "",
      client: { token_endpoint_auth_method: method },
    }));
  });
});
