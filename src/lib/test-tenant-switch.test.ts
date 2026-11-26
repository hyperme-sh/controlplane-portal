import { expect, it } from "vitest";
import { hypermeshPortalDestination } from "./hypermesh-navigation";
import { testTenantSwitchDashboard } from "./test-tenant-switch";

it("admits the existing dashboard alias and its landing page only", () => {
  const destination = hypermeshPortalDestination("portal.test.hyperme.sh", "/dashboard");
  expect(destination).toBeTruthy();
  expect(testTenantSwitchDashboard("/dashboard")).toBe(true);
  expect(testTenantSwitchDashboard(destination!)).toBe(true);
  expect(testTenantSwitchDashboard("/dashboard/hypermesh/account")).toBe(false);
  expect(testTenantSwitchDashboard("/operator")).toBe(false);
});
