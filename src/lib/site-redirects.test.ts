import { describe, expect, it } from "vitest";

import {
  PERMANENT_PORTAL_REDIRECTS,
  STABLE_AGENT_AND_RETURN_PATHS,
  permanentRedirectFor,
} from "./site-redirects";
import { hypermeshPortalDestination } from "./hypermesh-navigation";

describe("permanent portal redirects", () => {
  it("sends moved AIuditor bookmarks to the product section", () => {
    expect(permanentRedirectFor("/dashboard/hypermesh/aiuditor")).toBe("/dashboard/aiuditor");
    expect(permanentRedirectFor("/dashboard/hypermesh/aiuditor/inbox")).toBe("/dashboard/aiuditor/inbox");
  });

  it("sends the retired Stripe card Checkout success URL to leases", () => {
    expect(permanentRedirectFor("/dashboard/hypermesh/renter/checkout/return")).toBe(
      "/dashboard/hypermesh/renter/leases",
    );
  });

  it("exports only permanent rules for next.config", () => {
    expect(PERMANENT_PORTAL_REDIRECTS.length).toBeGreaterThan(0);
    for (const rule of PERMANENT_PORTAL_REDIRECTS) {
      expect(rule.permanent).toBe(true);
      expect(rule.source.startsWith("/")).toBe(true);
      expect(rule.destination.startsWith("/")).toBe(true);
    }
  });
});

describe("stable agent and Stripe return URLs", () => {
  it.each([...STABLE_AGENT_AND_RETURN_PATHS])("does not permanently redirect %s", (path) => {
    const pathname = path.split("?", 1)[0];
    expect(permanentRedirectFor(pathname)).toBeNull();
  });

  it.each([
    "/dashboard/hypermesh/host/approve/request-id",
    "/dashboard/hypermesh/host/connect/request-id",
    "/dashboard/hypermesh/enroll",
    "/dashboard/hypermesh/host/payouts/return",
    "/dashboard/hypermesh/host/payouts/refresh",
  ])("does not portal-alias %s on the public Hypermesh host", (path) => {
    expect(hypermeshPortalDestination("portal.hyperme.sh", path)).toBeNull();
    expect(hypermeshPortalDestination("portal.test.hyperme.sh", path)).toBeNull();
  });

  it("keeps Stripe platform Checkout query returns on /dashboard/payments", () => {
    for (const search of ["?checkout=success", "?checkout=cancel"]) {
      expect(hypermeshPortalDestination("portal.hyperme.sh", "/dashboard/payments", search)).toBeNull();
    }
  });
});
