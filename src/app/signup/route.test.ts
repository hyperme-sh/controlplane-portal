import { afterEach, describe, expect, it, vi } from "vitest";

const signIn = vi.fn();
const auth = vi.fn();

vi.mock("@/auth", () => ({
  auth: () => auth(),
  signIn: (...args: unknown[]) => signIn(...args),
}));

import { GET } from "@/app/signup/route";

afterEach(() => {
  vi.unstubAllEnvs();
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

  it.each([
    ["portal.hyperme.sh", "auth.hyperme.sh", "microsoft", "microsoft-hyperme"],
    ["portal.test.hyperme.sh", "auth.hyperme.sh", "microsoft", "microsoft"],
    ["portal.hyperme.sh", "auth.test.hyperme.sh", "microsoft", "microsoft"],
    ["portal.hyperme.sh", "auth.hyperme.sh", "github", "github"],
  ])("uses the configured broker for %s and %s with %s", async (portal, issuer, provider, alias) => {
    vi.stubEnv("AUTH_URL", `https://${portal}`);
    vi.stubEnv("AUTH_KEYCLOAK_ISSUER", `https://${issuer}/realms/controlplane`);
    auth.mockResolvedValue(null);
    await GET(signupRequest(`?provider=${provider}&callbackUrl=%2Fdashboard%2Fregister`));
    expect(signIn).toHaveBeenCalledWith(
      "keycloak",
      { redirectTo: "/dashboard/register" },
      { kc_idp_hint: alias },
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
