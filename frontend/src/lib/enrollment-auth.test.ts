import { describe, expect, it } from "vitest";

import { enrollmentAuthUrl } from "@/lib/enrollment-auth";
import { getGatewayBaseUrl } from "@/lib/gateway-openapi";

describe("enrollment auth prefix", () => {
  it("matches the existing switch-tenant client prefix", () => {
    const base = getGatewayBaseUrl();
    expect(`${base}/auth/switch-tenant`).toBe(
      `${getGatewayBaseUrl()}/auth/switch-tenant`
    );
    expect(enrollmentAuthUrl("/siwe/nonce")).toBe(`${base}/auth/siwe/nonce`);
    expect(enrollmentAuthUrl("/siwe/bind")).toBe(`${base}/auth/siwe/bind`);
    expect(enrollmentAuthUrl("/enrollment/grant")).toBe(
      `${base}/auth/enrollment/grant`
    );
  });
});
