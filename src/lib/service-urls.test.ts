import { afterEach, describe, expect, it, vi } from "vitest";
import { getUserServiceBaseUrl, getAclServiceBaseUrl, getMarketplaceServiceBaseUrl,
  getPaymentServiceBaseUrl, getAiServiceBaseUrl, getApiKeysServiceBaseUrl, getHypermeshRouterBaseUrl } from "./service-urls";

afterEach(() => vi.unstubAllEnvs());
describe("public portal service routing", () => {
  it("uses the configured public edge rather than contacting the visitor's computer", () => {
    vi.stubEnv("NEXT_PUBLIC_CPEDGE_URL", "https://api.test.hyperme.sh/");
    for (const name of ["USER", "ACL", "MARKETPLACE", "PAYMENT", "AI", "API_KEYS"]) {
      vi.stubEnv(`NEXT_PUBLIC_${name}_SERVICE_URL`, "");
    }
    for (const url of [getUserServiceBaseUrl, getAclServiceBaseUrl, getMarketplaceServiceBaseUrl,
      getPaymentServiceBaseUrl, getAiServiceBaseUrl, getApiKeysServiceBaseUrl]) {
      expect(url()).toBe("https://api.test.hyperme.sh");
    }
  });
  it("preserves an explicit service deployment override", () => {
    vi.stubEnv("NEXT_PUBLIC_CPEDGE_URL", "https://api.test.hyperme.sh");
    vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL", "https://users.example/");
    expect(getUserServiceBaseUrl()).toBe("https://users.example");
  });
});


it.each([undefined, "", "   "])("refuses an absent IR router instead of requesting visitor loopback: %s", value => {
  vi.stubEnv("NEXT_PUBLIC_HYPERMESH_GATEWAY_URL", value);
  expect(() => getHypermeshRouterBaseUrl()).toThrow("IR router is not configured");
});
it("uses the explicitly configured runtime IR owner endpoint", () => {
  vi.stubEnv("NEXT_PUBLIC_HYPERMESH_GATEWAY_URL", " https://chat.test.hyperme.sh/ ");
  expect(getHypermeshRouterBaseUrl()).toBe("https://chat.test.hyperme.sh");
});

it("fails before making a request when the deployment has no API address", () => {
  vi.stubEnv("NEXT_PUBLIC_CPEDGE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL", "");
  expect(getUserServiceBaseUrl).toThrow("Portal API address is not configured");
});
