import { describe, expect, it } from "vitest";
import { rejectedPresentedCredential } from "./credential-rejection";

const current = {
  authorization: "Bearer current",
  tenantId: "tenant",
  accessToken: "current",
  currentTenantId: "tenant",
};

describe("presented credential rejection", () => {
  it("matches only a 401 for the credential and tenant still in use", () => {
    expect(rejectedPresentedCredential({ status: 401, ...current })).toBe(true);
    expect(rejectedPresentedCredential({ status: 403, ...current })).toBe(false);
    expect(rejectedPresentedCredential({ status: 503, ...current })).toBe(false);
    expect(rejectedPresentedCredential({ status: 401, ...current, authorization: "Bearer next" })).toBe(false);
    expect(rejectedPresentedCredential({ status: 401, ...current, tenantId: "other" })).toBe(false);
    expect(rejectedPresentedCredential({ status: 401, ...current, accessToken: null })).toBe(false);
  });
});
