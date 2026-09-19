import { test, expect } from "@playwright/test";

test.describe("local stack smoke", () => {
  test("login page renders", async ({ page }) => {
    await page.goto("/login");
    // exact, or this also matches the three "Sign in with …" IdP buttons.
    await expect(
      page.getByRole("button", { name: "Sign in", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in with Keycloak" })
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Sign in with Microsoft Entra" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in with GitHub" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in with Google" })
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /Sign in/ })).toHaveCount(4);
    await expect(
      page.getByRole("link", { name: /Get started/i })
    ).toHaveAttribute("href", "/dashboard/hypermesh/enroll");
    await expect(page.getByText("Control plane")).toHaveCount(0);
    await expect(page.getByText("API key mode")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Continue with API key/i })
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Continue with M2M token/i })
    ).toHaveCount(0);
  });

  test("unauthenticated user is redirected from dashboard to login", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });
});
