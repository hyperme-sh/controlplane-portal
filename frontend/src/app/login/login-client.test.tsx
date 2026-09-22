import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LoginClient } from "@/app/login/login-client";
import { AuthTransportProvider } from "@/lib/auth-transport-context";

const signIn = vi.fn();

vi.mock("next-auth/react", () => ({
  signIn: (...args: unknown[]) => signIn(...args),
}));

afterEach(() => {
  cleanup();
  signIn.mockReset();
  vi.unstubAllEnvs();
});

function renderLogin() {
  return render(
    <AuthTransportProvider>
      <LoginClient />
    </AuthTransportProvider>
  );
}

describe("LoginClient", () => {
  it("keeps local Sign in and Entra/GitHub/Google when brokers are set", () => {
    vi.stubEnv("NEXT_PUBLIC_SSO_PROVIDERS", "microsoft,github,google");
    renderLogin();

    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(
      screen.getByText(
        /Sign in to open your Hypermesh desk — catalog, leases, and host tools/i
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in with Keycloak" })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Keycloak/i)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Microsoft Entra" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with GitHub" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Google" })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: /Get started/i })
    ).toHaveAttribute("href", "/dashboard/hypermesh/enroll");
    expect(screen.getByRole("link", { name: "API access" })).toHaveAttribute(
      "href",
      "https://hyperme.sh/access"
    );

    expect(
      screen.queryByText(/no second Hypermesh IdP/i)
    ).not.toBeInTheDocument();
    expect(screen.queryByText("API key mode")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Continue with API key/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Continue with M2M token/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /wallet|SIWE/i })
    ).not.toBeInTheDocument();
  });

  it("local Sign in has no hint; Entra/GitHub/Google pass hints", async () => {
    vi.stubEnv("NEXT_PUBLIC_SSO_PROVIDERS", "microsoft,github,google");
    renderLogin();

    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Microsoft Entra" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with GitHub" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Google" })
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledWith("keycloak", { redirectTo: "/dashboard" });
    expect(signIn.mock.calls[0][2]).toBeUndefined();

    signIn.mockClear();
    await userEvent.click(
      screen.getByRole("button", { name: "Sign in with Microsoft Entra" })
    );
    expect(signIn).toHaveBeenCalledWith(
      "keycloak",
      { redirectTo: "/dashboard" },
      { kc_idp_hint: "microsoft" }
    );

    signIn.mockClear();
    await userEvent.click(
      screen.getByRole("button", { name: "Sign in with GitHub" })
    );
    expect(signIn).toHaveBeenCalledWith(
      "keycloak",
      { redirectTo: "/dashboard" },
      { kc_idp_hint: "github" }
    );

    signIn.mockClear();
    await userEvent.click(
      screen.getByRole("button", { name: "Sign in with Google" })
    );
    expect(signIn).toHaveBeenCalledWith(
      "keycloak",
      { redirectTo: "/dashboard" },
      { kc_idp_hint: "google" }
    );
  });

  it("keeps Sign in when brokers are unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_SSO_PROVIDERS", "");
    renderLogin();

    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in with Keycloak" })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Keycloak/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in with Microsoft Entra" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in with GitHub" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in with Google" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Get started/i })
    ).toHaveAttribute("href", "/dashboard/hypermesh/enroll");

    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledWith("keycloak", { redirectTo: "/dashboard" });
    expect(signIn.mock.calls[0][2]).toBeUndefined();
  });

  it("returns Get started visitors to enroll after sign in", async () => {
    render(
      <AuthTransportProvider>
        <LoginClient callbackUrl="/dashboard/hypermesh/enroll" />
      </AuthTransportProvider>
    );

    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(signIn).toHaveBeenCalledWith("keycloak", {
      redirectTo: "/dashboard/hypermesh/enroll",
    });
  });
});
