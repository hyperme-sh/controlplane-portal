import { describe, expect, it } from "vitest";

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
