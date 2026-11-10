import { afterEach, describe, expect, it, vi } from "vitest";
import { legacyAclServiceClient, legacyAiServiceClient, legacyEdgeClient, legacyMarketplaceServiceClient } from "./legacy-openapi";

afterEach(() => vi.unstubAllEnvs());

describe("archived monolith compatibility", () => {
  it("refuses unavailable scoped features before sending any request", async () => {
    vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
    const fetch = vi.spyOn(globalThis, "fetch");
    const requests = [
      () => legacyEdgeClient().POST("/api/v1/tenants/", { body: { name: "Must not provision", subdomain: "unused.invalid", admin_email: "unused@example.invalid", first_name: "Unused", last_name: "Fixture", gender: "other" } }),
      () => legacyAclServiceClient().GET("/api/v1/acl/policies"),
      () => legacyAiServiceClient().GET("/api/v1/ai/usage/summary", {}),
      () => legacyMarketplaceServiceClient().GET("/api/v1/marketplace/listings", { params: { query: {} } }),
    ];
    for (const request of requests) {
      await expect(request()).rejects.toThrow("unavailable in the configured service contracts");
    }
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();
  });
});
