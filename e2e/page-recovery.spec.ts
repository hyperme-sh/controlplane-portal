import { expect, test } from "@playwright/test";

// Part of the scheduled browser batch; never invoked from PR CI.
test("unknown public bookmarks preserve 404 and offer keyboard recovery", async ({ page }) => {
  const response = await page.goto("/obsolete-portal-bookmark");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page unavailable" })).toBeVisible();
  await expect(page).toHaveTitle(/Page unavailable/);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Return to overview" })).toBeFocused();
});

test("independent tabs retain safe task titles", async ({ page, context }) => {
  await page.goto("/signed-out");
  const other = await context.newPage();
  await other.goto("/obsolete-private-resource-name");
  await expect(page).toHaveTitle(/Signed out/);
  await expect(other).toHaveTitle(/Page unavailable/);
  expect(await other.title()).not.toContain("private-resource-name");
});
