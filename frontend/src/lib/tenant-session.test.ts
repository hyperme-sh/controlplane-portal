import { describe, expect, it } from "vitest";

import { HYPERMESH_MARKETPLACE_TENANT_ID } from "@/lib/hypermesh-marketplace";
import { checkoutMayStart } from "@/lib/tenant-session";

describe("marketplace tenant and checkout gate", () => {
  it("uses the in-tree Hypermesh marketplace tenant id", () => {
    expect(HYPERMESH_MARKETPLACE_TENANT_ID).toBe(
      "8f8e8d8c-7b6a-4a59-8c3d-2e1f0a9b8c7d"
    );
  });

  it("refuses checkout on a raw OIDC token", () => {
    expect(
      checkoutMayStart({
        mode: "oidc",
        accessToken: "keycloak-jwt",
        apiKey: null,
        tenantId: HYPERMESH_MARKETPLACE_TENANT_ID,
        tokenKind: "oidc",
      })
    ).toBe(false);
    expect(
      checkoutMayStart({
        mode: "oidc",
        accessToken: null,
        apiKey: null,
        tenantId: HYPERMESH_MARKETPLACE_TENANT_ID,
        tokenKind: "none",
      })
    ).toBe(false);
  });

  it("allows checkout only with a tenant-session JWT", () => {
    expect(
      checkoutMayStart({
        mode: "oidc",
        accessToken: "tenant-session:8f8e8d8c-7b6a-4a59-8c3d-2e1f0a9b8c7d",
        apiKey: null,
        tenantId: HYPERMESH_MARKETPLACE_TENANT_ID,
        tokenKind: "tenant_session",
      })
    ).toBe(true);
  });

  it("blocks portal API-key checkout", () => {
    expect(
      checkoutMayStart({
        mode: "api_key",
        accessToken: null,
        apiKey: "prefix.secret",
        tenantId: HYPERMESH_MARKETPLACE_TENANT_ID,
        tokenKind: "api_key",
      })
    ).toBe(false);
  });
});
