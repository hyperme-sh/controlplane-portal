import { afterEach, describe, expect, it, vi } from "vitest";

const signIn = vi.fn();
const auth = vi.fn();

vi.mock("@/auth", () => ({
  auth: () => auth(),
  signIn: (...args: unknown[]) => signIn(...args),
}));

import { GET } from "@/app/signup/route";

afterEach(() => {
  signIn.mockReset();
  auth.mockReset();
});

function signupRequest(query: string) {
  return new Request(`http://portal.test.hyperme.sh/signup${query}`);
}

describe("GET /signup", () => {
  it("opens provider sign-in for the enroll callback without requesting local registration", async () => {
    auth.mockResolvedValue(null);

    await GET(
      signupRequest(
        "?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll%3Fas%3Drenter",
      ),
    );

    expect(signIn).toHaveBeenCalledWith(
      "keycloak",
      { redirectTo: "/dashboard/hypermesh/enroll?as=renter" },
    );
  });

  it("starts the identity provider and returns to the registration form", async () => {
    auth.mockResolvedValue(null);

    await GET(
      signupRequest(
        "?provider=google&callbackUrl=%2Fdashboard%2Fregister",
      ),
    );

    expect(signIn).toHaveBeenCalledWith(
      "keycloak",
      { redirectTo: "/dashboard/register" },
      { kc_idp_hint: "google" },
    );
  });

  it("retries on the signup path", async () => {
    auth.mockResolvedValue(null);

    const response = await GET(
      signupRequest(
        "?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll&error=OAuthSignin",
      ),
    );
    const html = await response?.text();

    expect(response?.status).toBe(200);
    expect(html).toContain(
      'href="/signup?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll"',
    );
    expect(html).not.toMatch(/Keycloak/i);
    expect(signIn).not.toHaveBeenCalled();
  });
});


it("keeps production local registration disabled", async () => {
  const { readFileSync } = await import("node:fs");
  const realm = JSON.parse(readFileSync("../infra/keycloak/import/controlplane-realm.json", "utf8"));
  expect(realm.registrationAllowed).toBe(false);
});
