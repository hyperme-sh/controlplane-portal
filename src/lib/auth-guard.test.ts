import { describe, expect, it } from "vitest";
import {
  isProtectedDashboardPath,
  isHypermeshHostDestination,
  hypermeshJoinTarget,
  loginCallbackUrl,
  loginHandoff,
  safeCallbackUrl,
  shouldRedirectToLogin,
  safeHypermeshNext,
} from "./auth-guard";

describe("auth-guard", () => {
  it("requires host membership for host home and children, not renter query values", () => {
    for (const path of ["/dashboard/hypermesh/host", "/dashboard/hypermesh/host/", "/dashboard/hypermesh/host/approve/request"]) {
      expect(isHypermeshHostDestination(path)).toBe(true);
      expect(hypermeshJoinTarget(path)).toContain("as=host");
    }
    expect(isHypermeshHostDestination("/dashboard/hypermesh/renter?next=/host/foo")).toBe(false);
    expect(isHypermeshHostDestination("/dashboard/hypermesh/hostile")).toBe(false);
  });
  it.each(["approve", "connect"])("returns signed-in owners directly to the %s handoff", (stage) => {
    const path = `/dashboard/hypermesh/host/${stage}/request-id`;
    const login = new URL(loginCallbackUrl(path), "https://portal.test.hyperme.sh");
    expect(login.searchParams.get("callbackUrl")).toBe(path);
  });
  it("marks /dashboard and nested paths as protected", () => {
    expect(isProtectedDashboardPath("/dashboard")).toBe(true);
    expect(isProtectedDashboardPath("/dashboard/users")).toBe(true);
    expect(isProtectedDashboardPath("/login")).toBe(false);
    expect(isProtectedDashboardPath("/")).toBe(false);
  });

  it("redirects unauthenticated users away from dashboard", () => {
    expect(shouldRedirectToLogin("/dashboard", false)).toBe(true);
    expect(shouldRedirectToLogin("/dashboard/settings", false)).toBe(true);
  });

  it("sends logged-out operators to sign-in with the exact benchmark destination", () => {
    const path = "/operator/benchmarks";
    expect(shouldRedirectToLogin(path, false)).toBe(true);
    expect(shouldRedirectToLogin(path, true)).toBe(false);
    expect(shouldRedirectToLogin("/operator-help", false)).toBe(false);
    const login = new URL(loginCallbackUrl(path, "?run=review"), "https://portal.test.hyperme.sh");
    expect(login.pathname).toBe("/login");
    expect(login.searchParams.get("callbackUrl")).toBe(path + "?run=review");
  });

  it("does not redirect when logged in", () => {
    expect(shouldRedirectToLogin("/dashboard", true)).toBe(false);
  });

  it("does not redirect public paths when logged out", () => {
    expect(shouldRedirectToLogin("/login", false)).toBe(false);
    expect(shouldRedirectToLogin("/", false)).toBe(false);
  });

  it("sends a logged-out enroll visit back to login with that path", () => {
    expect(loginCallbackUrl("/dashboard/hypermesh/enroll")).toBe(
      "/login?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll"
    );
    expect(loginCallbackUrl("/dashboard/hypermesh/enroll", "?as=host")).toBe(
      "/login?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll%3Fas%3Dhost"
    );
  });

  it("sends a logged-out host or renter page through join", () => {
    expect(loginCallbackUrl("/dashboard/hypermesh/host/enroll")).toBe(
      "/login?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll%3Fas%3Dhost%26next%3D%252Fdashboard%252Fhypermesh%252Fhost%252Fenroll"
    );
    expect(loginCallbackUrl("/dashboard/hypermesh/renter/catalog")).toContain(
      "as%3Drenter"
    );
    expect(loginCallbackUrl("/dashboard/hypermesh/renter/hosts")).toContain(
      "as%3Drenter"
    );
  });

  it("sends a logged-out visit straight to the provider", () => {
    expect(
      loginHandoff({
        isLoggedIn: false,
        callbackUrl: "/dashboard/hypermesh/enroll",
      })
    ).toEqual({ kind: "provider", url: "/dashboard/hypermesh/enroll" });
  });

  it("continues a logged-in visit to the callback", () => {
    expect(
      loginHandoff({
        isLoggedIn: true,
        callbackUrl: "/dashboard/hypermesh/enroll",
      })
    ).toEqual({ kind: "callback", url: "/dashboard/hypermesh/enroll" });
  });

  it("stays put when sign-in already failed", () => {
    expect(
      loginHandoff({
        isLoggedIn: false,
        callbackUrl: "/dashboard/hypermesh/enroll",
        error: "OAuthSignin",
      })
    ).toEqual({ kind: "failed", url: "/dashboard/hypermesh/enroll" });
  });

  it("keeps callback paths on this site", () => {
    expect(safeCallbackUrl("/dashboard/hypermesh/enroll")).toBe(
      "/dashboard/hypermesh/enroll"
    );
    expect(safeCallbackUrl("https://external.example.invalid")).toBe(
      "/dashboard"
    );
    expect(safeCallbackUrl("//evil.example")).toBe("/dashboard");
  });
});

describe("safeHypermeshNext", () => {
  it.each(["", "?view=overview&tab=hosts"])("keeps the dashboard return from login through enrollment %s", search => {
    const origin = "https://portal.hyperme.sh";
    const login = new URL(loginCallbackUrl("/dashboard/hypermesh", search), origin);
    const enrollment = new URL(login.searchParams.get("callbackUrl")!, origin);
    expect(enrollment.searchParams.get("as")).toBe("renter");
    expect(safeHypermeshNext(enrollment.searchParams.get("next"))).toBe("/dashboard/hypermesh" + search);
  });

  it("keeps Hypermesh continuations used by enroll handoff", () => {
    expect(safeHypermeshNext("/dashboard/hypermesh/host/approve/request-id")).toBe(
      "/dashboard/hypermesh/host/approve/request-id",
    );
    expect(safeHypermeshNext("/dashboard/hypermesh/host/connect/request-id")).toBe(
      "/dashboard/hypermesh/host/connect/request-id",
    );
    expect(safeHypermeshNext("/dashboard/hypermesh/renter/leases")).toBe(
      "/dashboard/hypermesh/renter/leases",
    );
  });

  it("rejects enroll itself and off-site values", () => {
    expect(safeHypermeshNext("/dashboard/hypermesh/enroll")).toBeNull();
    expect(safeHypermeshNext("/dashboard/hypermesh/enroll?as=host")).toBeNull();
    expect(safeHypermeshNext("/dashboard")).toBeNull();
    expect(safeHypermeshNext("/dashboard/hypermesh-other")).toBeNull();
    expect(safeHypermeshNext("https://evil.example/dashboard/hypermesh/host")).toBeNull();
    expect(safeHypermeshNext("//evil.example")).toBeNull();
    expect(safeHypermeshNext("/dashboard/hypermesh/host/approve/x\\y")).toBeNull();
  });
});
