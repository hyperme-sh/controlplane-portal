import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";
const { consumeHint } = vi.hoisted(() => ({ consumeHint: vi.fn() }));
vi.mock("@/lib/keycloak-logout-hint", () => ({ consumeKeycloakLogoutHint: consumeHint }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
it("ends Keycloak SSO with a fixed public return page and no cache", async () => {
  vi.stubEnv("AUTH_KEYCLOAK_ISSUER", "https://auth.test.hyperme.sh/realms/controlplane/");
  vi.stubEnv("AUTH_KEYCLOAK_ID", "controlplane-frontend");
  vi.stubEnv("AUTH_URL", "https://portal.test.hyperme.sh");
  const response = await GET(new Request("https://internal/signout/keycloak?callbackUrl=https://evil.example"));
  const url = new URL(response.headers.get("location")!);
  expect(url.origin).toBe("https://auth.test.hyperme.sh");
  expect(url.pathname).toBe("/realms/controlplane/protocol/openid-connect/logout");
  expect(url.searchParams.get("client_id")).toBe("controlplane-frontend");
  expect(url.searchParams.get("post_logout_redirect_uri")).toBe("https://portal.test.hyperme.sh/signed-out");
  expect(response.headers.get("cache-control")).toBe("no-store");
});

it("sends the session-bound ID token as a Keycloak logout hint", async () => {
  consumeHint.mockResolvedValue("session-id-token");
  const response = await GET(new Request("https://portal.test.hyperme.sh/signout/keycloak?id_token_hint=untrusted"));
  expect(new URL(response.headers.get("location")!).searchParams.get("id_token_hint")).toBe("session-id-token");
});

it("ends the fixture's provider session and clears the fixture cookie", async () => {
  vi.stubEnv("AUTH_KEYCLOAK_ISSUER", "https://auth.test.hyperme.sh/realms/controlplane");
  vi.stubEnv("AUTH_URL", "https://portal.test.hyperme.sh");
  vi.stubEnv("PORTAL_NIGHTLY_RUN_CONFIG", "{}");
  vi.stubEnv("PORTAL_TEST_TENANT_SWITCH_SUBJECT", "10963c44-91a2-542b-aa27-c63d7bacd9cb");
  const request = new Request("https://portal.test.hyperme.sh/signout/keycloak", {
    headers: { cookie: "__Host-portal-test-tenant-switch=1" },
  });
  consumeHint.mockResolvedValue("fixture-id-token");

  const response = await GET(request);
  const target = new URL(response.headers.get("location")!);
  expect(target.origin).toBe("https://auth.test.hyperme.sh");
  expect(target.searchParams.get("id_token_hint")).toBe("fixture-id-token");
  expect(target.searchParams.get("post_logout_redirect_uri")).toBe("https://portal.test.hyperme.sh/signed-out");
  expect(response.headers.get("set-cookie")).toContain("__Host-portal-test-tenant-switch=; Path=/; Max-Age=0");

  consumeHint.mockResolvedValue(undefined);
  expect((await GET(request)).headers.get("location")).toBe("https://portal.test.hyperme.sh/signed-out");
});
