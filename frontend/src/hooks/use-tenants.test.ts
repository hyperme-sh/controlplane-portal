import { describe, expect, it } from "vitest";

import { gatewayClient } from "@/lib/gateway-openapi";

import { subdomainLabelToFqdn } from "./use-tenants";

describe("subdomainLabelToFqdn", () => {
  it("appends the host main domain", () => {
    expect(subdomainLabelToFqdn("Acme", "fsrapp.com")).toBe("acme.fsrapp.com");
  });

  it("does not double-append when a FQDN is pasted", () => {
    expect(subdomainLabelToFqdn("acme.fsrapp.com", "fsrapp.com")).toBe(
      "acme.fsrapp.com"
    );
  });
});

describe("gateway tenant list", () => {
  it("GETs /api/v1/tenants from the gateway", async () => {
    const { data, error, response } = await gatewayClient().GET(
      "/api/v1/tenants/",
      { params: { query: { skip: 0, limit: 100 } } }
    );
    expect(error).toBeUndefined();
    expect(response.ok).toBe(true);
    expect(data?.tenants.map((t) => t.name)).toEqual(["Acme", "Globex"]);
  });
});
