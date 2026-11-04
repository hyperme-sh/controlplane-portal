import { afterEach, describe, expect, it, vi } from "vitest";

const signIn = vi.fn();
const auth = vi.fn();

vi.mock("@/auth", () => ({
  auth: () => auth(),
  signIn: (...args: unknown[]) => signIn(...args),
}));

import { GET } from "@/app/login/route";

afterEach(() => {
  signIn.mockReset();
  auth.mockReset();
});

function loginRequest(query: string) {
  return new Request(`http://portal.test.hyperme.sh/login${query}`);
}

describe("GET /login", () => {
  it("continues a usable session when proactive refresh is temporarily unavailable", async () => {
    auth.mockResolvedValue({ accessToken: "still-valid", authError: "RefreshUnavailable" });
    const response = await GET(loginRequest("?callbackUrl=%2Fdashboard%2Fhypermesh%2Fhost"));
    expect(response?.headers.get("location")).toBe("http://portal.test.hyperme.sh/dashboard/hypermesh/host");
    expect(signIn).not.toHaveBeenCalled();
  });
  it("restarts sign-in when the saved token cannot be refreshed", async () => {
    auth.mockResolvedValue({ user: { email: "owner@example.com" }, authError: "SignInRequired" });
    await GET(loginRequest("?callbackUrl=%2Fdashboard%2Fhypermesh%2Fhost"));
    expect(signIn).toHaveBeenCalledWith("keycloak", { redirectTo: "/dashboard/hypermesh/host" });
  });
  it("starts provider sign-in for the enroll callback", async () => {
    auth.mockResolvedValue(null);

    await GET(
      loginRequest("?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll")
    );

    expect(signIn).toHaveBeenCalledWith("keycloak", {
      redirectTo: "/dashboard/hypermesh/enroll",
    });
  });

  it("drops an off-site callback before starting sign-in", async () => {
    auth.mockResolvedValue(null);

    await GET(
      loginRequest(
        "?callbackUrl=https%3A%2F%2Fgithub.com%2FFyberLabs%2Fpanopticon"
      )
    );

    expect(signIn).toHaveBeenCalledWith("keycloak", {
      redirectTo: "/dashboard",
    });
  });

  it("shows a retry instead of a second sign-in form", async () => {
    auth.mockResolvedValue(null);

    const response = await GET(
      loginRequest(
        "?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll&error=OAuthSignin"
      )
    );
    if (!response) throw new Error("Failed sign-in must return a retry response");
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain("Sign-in did not complete.");
    expect(html).toContain(
      'href="/login?callbackUrl=%2Fdashboard%2Fhypermesh%2Fenroll"'
    );
    expect(html).not.toMatch(/Keycloak/i);
    expect(html).not.toMatch(/<form/i);
    expect(signIn).not.toHaveBeenCalled();
  });
});
