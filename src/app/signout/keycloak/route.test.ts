import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";
afterEach(() => vi.unstubAllEnvs());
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
