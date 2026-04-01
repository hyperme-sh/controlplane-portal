import { describe, expect, it } from "vitest";
import { buildGatewayHeaders } from "./gateway-headers";

describe("buildGatewayHeaders", () => {
  it("OIDC mode sets Bearer and X-Tenant-ID", () => {
    const headers = buildGatewayHeaders({
      mode: "oidc",
      accessToken: "jwt",
      tenantId: "00000000-0000-0000-0000-000000000001",
    });
    expect(headers).toEqual({
      Authorization: "Bearer jwt",
      "X-Tenant-ID": "00000000-0000-0000-0000-000000000001",
    });
  });

  it("client_credentials mode sets Bearer like OIDC", () => {
    const headers = buildGatewayHeaders({
      mode: "client_credentials",
      accessToken: "m2m-jwt",
      tenantId: "00000000-0000-0000-0000-000000000001",
    });
    expect(headers).toEqual({
      Authorization: "Bearer m2m-jwt",
      "X-Tenant-ID": "00000000-0000-0000-0000-000000000001",
    });
  });

  it("API key mode sets X-Api-Key and X-Tenant-ID without Bearer", () => {
    const headers = buildGatewayHeaders({
      mode: "api_key",
      apiKey: "prefix.secret",
      accessToken: "should-be-ignored",
      tenantId: "11111111-1111-1111-1111-111111111111",
    });
    expect(headers).toEqual({
      "X-Api-Key": "prefix.secret",
      "X-Tenant-ID": "11111111-1111-1111-1111-111111111111",
    });
    expect((headers as Record<string, string>).Authorization).toBeUndefined();
  });
});
