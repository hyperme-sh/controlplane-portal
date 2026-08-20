import { describe, expect, it } from "vitest";

import {
  DEFAULT_KEYCLOAK_ISSUER,
  keycloakAccountUrls,
  keycloakIssuerFromEnv,
} from "./keycloak-account";

describe("keycloakIssuerFromEnv", () => {
  it("falls back to the compose issuer", () => {
    expect(keycloakIssuerFromEnv(undefined)).toBe(DEFAULT_KEYCLOAK_ISSUER);
    expect(keycloakIssuerFromEnv("")).toBe(DEFAULT_KEYCLOAK_ISSUER);
  });

  it("trims a trailing slash", () => {
    expect(
      keycloakIssuerFromEnv("http://localhost:8081/realms/controlplane/")
    ).toBe("http://localhost:8081/realms/controlplane");
  });
});

describe("keycloakAccountUrls", () => {
  it("builds account and MFA console URLs", () => {
    expect(
      keycloakAccountUrls("http://localhost:8081/realms/controlplane")
    ).toEqual({
      account: "http://localhost:8081/realms/controlplane/account",
      mfa: "http://localhost:8081/realms/controlplane/account/#/account-security/signing-in",
    });
  });

  it("returns null for a blank issuer", () => {
    expect(keycloakAccountUrls("")).toBeNull();
    expect(keycloakAccountUrls("   ")).toBeNull();
  });
});
