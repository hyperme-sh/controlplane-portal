import { describe, expect, it } from "vitest";

import { DEFAULT_SSO_BROKERS, ssoBrokersFromEnv } from "./sso-providers";

describe("ssoBrokersFromEnv", () => {
  it("defaults to Entra, GitHub, and Google (realm aliases)", () => {
    expect(ssoBrokersFromEnv(undefined)).toEqual([...DEFAULT_SSO_BROKERS]);
    expect(ssoBrokersFromEnv(undefined).map((b) => b.alias)).toEqual([
      "microsoft",
      "github",
      "google",
    ]);
  });

  it("hides SSO buttons when NEXT_PUBLIC_SSO_PROVIDERS is empty", () => {
    expect(ssoBrokersFromEnv("")).toEqual([]);
  });

  it("filters to a subset of known aliases", () => {
    expect(ssoBrokersFromEnv("microsoft, google")).toEqual([
      { alias: "microsoft", label: "Microsoft Entra" },
      { alias: "google", label: "Google" },
    ]);
  });

  it("passes through unknown aliases without inventing labels", () => {
    expect(ssoBrokersFromEnv("microsoft,okta")).toEqual([
      { alias: "microsoft", label: "Microsoft Entra" },
      { alias: "okta", label: "okta" },
    ]);
  });
});
