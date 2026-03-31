import { describe, expect, it } from "vitest";
import {
  isProtectedDashboardPath,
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
});
