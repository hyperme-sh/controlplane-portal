import { describe, expect, it } from "vitest";
import { hypermeshPortalDestination } from "./hypermesh-navigation";

describe("Hypermesh portal bookmarks", () => {
  it.each(["portal.hyperme.sh", "portal.test.hyperme.sh"])("maps legacy console pages on %s", host => {
    expect(hypermeshPortalDestination(host, "/dashboard")).toBe("/dashboard/hypermesh");
    for (const page of ["register", "settings"]) expect(hypermeshPortalDestination(host, `/dashboard/${page}`)).toBe("/dashboard/hypermesh/account");
    expect(hypermeshPortalDestination(host, "/dashboard/marketplace")).toBe("/dashboard/hypermesh/renter/catalog");
    expect(hypermeshPortalDestination(host, "/dashboard/payments")).toBe("/dashboard/hypermesh/renter/receipts");
  });
  it("preserves existing payment return handling", () => {
    expect(hypermeshPortalDestination("portal.test.hyperme.sh", "/dashboard/payments", "?checkout=success")).toBeNull();
  });
  it("leaves platform pages on other origins and approval deep links unchanged", () => {
    expect(hypermeshPortalDestination("console.example", "/dashboard/settings")).toBeNull();
    expect(hypermeshPortalDestination("portal.test.hyperme.sh", "/dashboard/hypermesh/host/approve/request")).toBeNull();
  });
});
