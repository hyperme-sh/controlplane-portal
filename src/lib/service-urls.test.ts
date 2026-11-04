import { afterEach, describe, expect, it, vi } from "vitest";
import { getUserServiceBaseUrl, getAclServiceBaseUrl, getMarketplaceServiceBaseUrl,
  getPaymentServiceBaseUrl, getAiServiceBaseUrl, getApiKeysServiceBaseUrl } from "./service-urls";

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
