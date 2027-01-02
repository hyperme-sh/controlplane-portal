import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const signIn = vi.fn();
const auth = vi.fn();

vi.mock("@/auth", () => ({
  auth: () => auth(),
  signIn: (...args: unknown[]) => signIn(...args),
}));

import { loginCallbackUrl } from "@/lib/auth-guard";
import { GET } from "@/app/login/route";

afterEach(() => {
  signIn.mockReset();
  auth.mockReset();
  vi.unstubAllEnvs();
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
  it("starts the configured provider for a session without an access token", async () => {
    auth.mockResolvedValue({ user: { email: "owner@example.com" } });
    await GET(loginRequest("?callbackUrl=%2Foperator%2Fbenchmarks%3Frun%3Dreview"));
    expect(signIn).toHaveBeenCalledWith("keycloak", { redirectTo: "/operator/benchmarks?run=review" });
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
        "?callbackUrl=https%3A%2F%2Fexternal.example.invalid"
      )
    );

    expect(signIn).toHaveBeenCalledWith("keycloak", {
      redirectTo: "/dashboard",
    });
  });

  it("starts the declared TEST fixture's native sign-in through a host-only flow cookie", async () => {
    const url = "https://portal.test.hyperme.sh/login?flow=test-tenant-switch&callbackUrl=%2Foperator";
    vi.stubEnv("AUTH_URL", "https://portal.test.hyperme.sh");
    vi.stubEnv("AUTH_KEYCLOAK_ISSUER", "https://auth.test.hyperme.sh/realms/controlplane");
    expect((await GET(new Request(url)))?.status).toBe(404);
    vi.stubEnv("PORTAL_TEST_TENANT_SWITCH_SUBJECT", "10963c44-91a2-542b-aa27-c63d7bacd9cb");
    expect((await GET(new Request(url.replace("portal.test.", "portal."))))?.status).toBe(404);
    expect(signIn).not.toHaveBeenCalled();

    const target = "https://auth.test.hyperme.sh/realms/controlplane/protocol/openid-connect/auth";
    signIn.mockResolvedValue(target);
    const response = await GET(new Request(url));
    expect(signIn).toHaveBeenCalledWith("keycloak", { redirect: false, redirectTo: "/dashboard" },
      { prompt: "login" });
    expect(response?.headers.get("location")).toBe(target);
    const cookie = response?.headers.get("set-cookie");
    expect(cookie).toContain("__Host-portal-test-tenant-switch=1; Path=/;");
    expect(cookie).toContain("Secure; HttpOnly; SameSite=lax");
    expect(cookie).not.toMatch(/domain=/i);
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

describe("retry after a cancelled Keycloak callback", () => {
  const origin = "https://portal.hyperme.sh";
  function retry(saved: string, extra = "") {
    const request = new NextRequest(origin + "/login?error=OAuthCallbackError" + extra, {
      headers: { cookie: `__Secure-authjs.callback-url=${encodeURIComponent(saved)}` },
    });
    return GET(request);
  }

  it.each([
    "as=renter",
    "as=host",
    "as=host&next=%2Fdashboard%2Fhypermesh%2Fhost%2Fenroll",
    "as=renter&next=%2Fdashboard%2Fhypermesh%2Frenter%2Fcatalog",
    "as=renter&next=%2Fdashboard%2Fhypermesh%2Frenter%2Fhardware",
    "as=renter&next=%2Fdashboard%2Fhypermesh%2Frenter%2Fhosts",
  ])("keeps the enrollment query %s until the user retries", async query => {
    auth.mockResolvedValue(null);
    const path = `/dashboard/hypermesh/enroll?${query}`;
    const html = await (await retry(origin + path))!.text();
    const link = html.match(/href="([^"]+)"/)?.[1];
    expect(link).toBe("/login?callbackUrl=" + encodeURIComponent(path));
    expect(signIn).not.toHaveBeenCalled();
    await GET(new Request(origin + link));
    expect(signIn).toHaveBeenCalledWith("keycloak", { redirectTo: path });
  });

  it.each([
    ["/dashboard/hypermesh/host", "host"],
    ["/dashboard/hypermesh", "renter"],
  ])("retries the original dashboard login for %s", async (destination, role) => {
    auth.mockResolvedValue(null);
    const login = loginCallbackUrl(destination);
    const target = new URL(login, origin).searchParams.get("callbackUrl");
    expect(target).toBe(`/dashboard/hypermesh/enroll?as=${role}&next=${encodeURIComponent(destination)}`);
    const html = await (await retry(origin + target))!.text();
    expect(html).toContain(`href="${login}"`);
    expect(signIn).not.toHaveBeenCalled();
    await GET(new Request(origin + login));
    expect(signIn).toHaveBeenCalledWith("keycloak", { redirectTo: target });
  });

  it("ignores unrelated saved URLs and respects an explicit callback", async () => {
    auth.mockResolvedValue(null);
    const path = "/dashboard/hypermesh/enroll?as=host";
    for (const saved of ["https://other.example" + path, origin + "/operator", origin + path + "&extra=1",
      origin + path + "&next=%2Fdashboard%2Fhypermesh%2Frenter%2Fcatalog",
      origin + path + "&next=%2Fdashboard%2Fhypermesh%2Fhost%2Fenroll&extra=1",
    ]) {
      expect(await (await retry(saved))!.text()).toContain('href="/login?callbackUrl=%2Fdashboard"');
    }
    expect(await (await retry(origin + path, "&callbackUrl=%2Fdashboard%2Faccount"))!.text())
      .toContain('href="/login?callbackUrl=%2Fdashboard%2Faccount"');
  });
});
