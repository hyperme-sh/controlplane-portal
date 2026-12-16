import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("./portal-secret", () => ({ portalSecret: (_: string, env = process.env) => env.AUTH_SECRET }));
import { consumeKeycloakLogoutHint, rememberKeycloakLogoutHint } from "./keycloak-logout-hint";

const { get, set } = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get, set }) }));

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "test-only-secret-for-the-logout-hint");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("carries the encrypted hint only to the logout route and expires it on consumption", async () => {
  await rememberKeycloakLogoutHint("issuer-session-id-token");
  const [name, value, options] = set.mock.calls[0];
  expect(value).not.toContain("issuer-session-id-token");
  expect(options).toMatchObject({ path: "/signout/keycloak", httpOnly: true, maxAge: 60 });
  get.mockReturnValue({ value });
  await expect(consumeKeycloakLogoutHint()).resolves.toBe("issuer-session-id-token");
  expect(set).toHaveBeenLastCalledWith(name, "", expect.objectContaining({ maxAge: 0 }));
});

it("does not forward a missing or altered hint", async () => {
  await expect(consumeKeycloakLogoutHint()).resolves.toBeUndefined();
  get.mockReturnValue({ value: "altered" });
  await expect(consumeKeycloakLogoutHint()).resolves.toBeUndefined();
});
