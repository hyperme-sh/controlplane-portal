import { test, expect } from "@playwright/test";

test.describe("local stack smoke", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/protocol/openid-connect/auth**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<!doctype html><title>Sign in</title>",
      });
    });
  });

  test("login goes straight to the identity provider", async ({ page }) => {
    await page.goto("/login?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll");
    await expect(page).toHaveURL(/\/protocol\/openid-connect\/auth/);
    const url = new URL(page.url());
    expect(url.searchParams.get("client_id")).toBe("controlplane-frontend");
    expect(url.searchParams.get("redirect_uri")).toContain(
      "/api/auth/callback/keycloak"
    );
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("response_type")).toBe("code");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
    await expect(page.getByText("API key mode")).toHaveCount(0);
  });

  test("unauthenticated user leaves the dashboard for the identity provider", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/protocol\/openid-connect\/auth/);
    expect(page.url()).not.toContain("/login");
  });
});
