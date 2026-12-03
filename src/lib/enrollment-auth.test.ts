import { describe, expect, it } from "vitest";

import { enrollmentAuthUrl } from "@/lib/enrollment-auth";
import { getGatewayBaseUrl } from "@/lib/edge-openapi";

describe("enrollment auth prefix", () => {
  it("matches the existing switch-tenant client prefix", () => {
    const base = getGatewayBaseUrl();
    expect(enrollmentAuthUrl("switch-tenant")).toBe(`${base}/auth/switch-tenant`);
    expect(enrollmentAuthUrl("/enrollment/grant")).toBe(
      `${base}/auth/enrollment/grant`
    );
  });
});
