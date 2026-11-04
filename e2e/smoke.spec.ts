import http from "node:http";

import { expect, test } from "@playwright/test";

/**
 * Playwright continues a redirect without calling page.route, so a route
 * stub never sees the identity-provider hop. Answer that hop locally.
 * The issuer in CI is http://127.0.0.1:8081/realms/controlplane.
 */
const issuer = new URL(
  process.env.AUTH_KEYCLOAK_ISSUER ??
    "http://127.0.0.1:8081/realms/controlplane"
);

test.describe("local stack smoke", () => {
  test.describe.configure({ mode: "serial" });

  let idp: http.Server;

  test.beforeAll(async () => {
    idp = http.createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<!doctype html><title>Sign in</title>");
    });
    await new Promise<void>((resolve, reject) => {
      idp.once("error", reject);
      idp.listen(Number(issuer.port || 80), "127.0.0.1", () => resolve());
    });
  });

  test.afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      idp.close((err) => (err ? reject(err) : resolve()));
    });
  });

  test("root opens the dashboard login flow", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/protocol\/openid-connect\/auth/);
    expect(new URL(page.url()).searchParams.get("client_id")).toBe("controlplane-frontend");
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
    expect(url.searchParams.get("prompt")).toBeNull();
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
    await expect(page.getByText("API key mode")).toHaveCount(0);
  });

  test("signup opens supported provider sign-in", async ({ page }) => {
    await page.goto(
      "/signup?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll%3Fas%3Drenter",
    );
    await expect(page).toHaveURL(/\/protocol\/openid-connect\/auth/);
    const url = new URL(page.url());
    expect(url.searchParams.get("prompt")).toBeNull();
    expect(url.searchParams.get("client_id")).toBe("controlplane-frontend");
    expect(url.searchParams.get("redirect_uri")).toContain(
      "/api/auth/callback/keycloak",
    );
  });

  test("unauthenticated user leaves the dashboard for the identity provider", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/protocol\/openid-connect\/auth/);
    expect(page.url()).not.toContain("/login");
  });
});
