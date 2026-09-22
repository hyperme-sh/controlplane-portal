import { describe, expect, it } from "vitest";
import {
  isProtectedDashboardPath,
  loginCallbackUrl,
  safeCallbackUrl,
  shouldRedirectToLogin,
} from "./auth-guard";

describe("auth-guard", () => {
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
  });

  it("keeps callback paths on this site", () => {
    expect(safeCallbackUrl("/dashboard/hypermesh/enroll")).toBe(
      "/dashboard/hypermesh/enroll"
    );
    expect(safeCallbackUrl("https://github.com/FyberLabs/panopticon")).toBe(
      "/dashboard"
    );
    expect(safeCallbackUrl("//evil.example")).toBe("/dashboard");
  });
});
