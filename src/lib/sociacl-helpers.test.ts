import { describe, expect, it } from "vitest";

import {
  buildPredicate,
  buildShareCreateBody,
  buildViewerContext,
  decisionLabel,
  milesToKm,
  predicateSummary,
  reasonLabel,
  redactSecrets,
  safeErrorMessage,
  summarizePolicy,
} from "@/lib/sociacl-helpers";

describe("sociacl helpers", () => {
  it("converts 10 miles to kilometers for the Design.md distance story", () => {
    expect(milesToKm(10)).toBeCloseTo(16.09344, 5);
  });

  it("builds the military / 10 miles / political-filter predicate from structured fields", () => {
    const pred = buildPredicate({
      minVerificationLevel: "2",
      minVouchCount: "",
      maxDistance: "10",
      distanceUnit: "mi",
      politicalTolerance: "unspecified",
      memberOfGroupId: "22222222-2222-2222-2222-222222222222",
      handleAllowlist: "",
      handleBlocklist: "",
    });
    expect(pred.min_verification_level).toBe(2);
    expect(pred.max_distance_km).toBeCloseTo(16.09344, 5);
    expect(pred.required_political_tolerance).toBe("unspecified");
    expect(pred.member_of_group_id).toBe(
      "22222222-2222-2222-2222-222222222222"
    );
  });

  it("omits empty optional fields on share create", () => {
    const body = buildShareCreateBody({
      resourceKind: "attribute_bundle",
      ownerUserId: "11111111-1111-1111-1111-111111111111",
      resourceUserId: "",
      resourceGroupId: "",
      bundleLabel: "orientation",
      mode: "release_if_match",
      maxUses: "",
      expiresAt: "",
      predicate: buildPredicate({
        minVerificationLevel: "2",
        minVouchCount: "",
        maxDistance: "16.1",
        distanceUnit: "km",
        politicalTolerance: "",
        memberOfGroupId: "",
        handleAllowlist: "a, b",
        handleBlocklist: "",
      }),
    });
    expect(body.resource_descriptor).toEqual({ label: "orientation" });
    expect(body.max_uses).toBeNull();
    expect(body.expires_at).toBeNull();
    expect(body.predicate.cross_network_handle_allowlist).toEqual(["a", "b"]);
  });

  it("marks client-reported distance as advisory on the evaluate context", () => {
    const ctx = buildViewerContext({
      sub: "",
      verificationLevel: "3",
      vouchCount: "1",
      distanceKm: "8",
      politicalView: "unspecified",
      crossNetworkHandle: "",
    });
    expect(ctx.distance_source).toBe("client");
    expect(ctx.verification_level).toBe(3);
  });

  it("summarizes a composed policy without inventing new engine rules", () => {
    const text = summarizePolicy({
      predicate: {
        min_verification_level: 2,
        max_distance_km: 16.1,
        required_political_tolerance: "unspecified",
        member_of_group_id: "22222222-2222-2222-2222-222222222222",
      },
      resourceKind: "attribute_bundle",
      mode: "release_if_match",
      bundleLabel: "orientation",
      ownerLabel: "alice@example.com",
      groupLabel: "Ops",
    });
    expect(text).toMatch(/release if match/i);
    expect(text).toMatch(/orientation/);
    expect(text).toMatch(/Ops/);
    expect(text).toMatch(/advisory/i);
  });

  it("redacts raw tokens from log-safe error strings", () => {
    const leaked =
      "evaluate failed token=tok_preview_share_xxxxxxxx_abcdef and Bearer abcdefghijklmnopqrstuvwxyz";
    expect(redactSecrets(leaked)).not.toMatch(/tok_preview_share/);
    expect(redactSecrets(leaked)).not.toMatch(/abcdefghijklmnopqrstuvwxyz/);
    expect(safeErrorMessage(new Error(leaked), "Evaluate failed")).toBe(
      redactSecrets(leaked)
    );
    expect(decisionLabel("deny")).toBe("Deny");
    expect(reasonLabel("verification_level")).toMatch(/verification/i);
    expect(predicateSummary({ min_verification_level: 2, max_distance_km: 10 })).toBe(
      "v≥2, ≤10km"
    );
  });
});
