import { expect, it } from "vitest";
import { ownerFeatureAvailable } from "./owner-feature-availability";

it("limits unavailable owner features to their exact legacy UI surface", () => {
  for (const feature of ["acl", "roles", "register"]) {
    expect(ownerFeatureAvailable(`/dashboard/${feature}`, true)).toBe(false);
    expect(ownerFeatureAvailable(`/dashboard/${feature}/nested`, true)).toBe(false);
    expect(ownerFeatureAvailable(`/dashboard/${feature}`, false)).toBe(true);
  }
  for (const path of ["/dashboard/ai", "/dashboard/marketplace", "/dashboard/hypermesh", "/dashboard/aiuditor", "/dashboard/users", "/dashboard/groups", "/dashboard/payments", "/dashboard/settings"]) {
    expect(ownerFeatureAvailable(path, true)).toBe(true);
  }
});
