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
  it("renders Keycloak PKCE and SSO brokers only", () => {
    vi.stubEnv("NEXT_PUBLIC_SSO_PROVIDERS", "microsoft,github,google");
    renderLogin();
    expect(screen.getByText("Control plane")).toBeInTheDocument();
    expect(screen.getByText(/Hypermesh \/ Hyperme\.sh/i)).toBeInTheDocument();
    expect(screen.getByText(/no second Hypermesh IdP/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Keycloak" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Microsoft Entra" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with GitHub" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Google" })
    ).toBeInTheDocument();
    expect(screen.queryByText("API key mode")).not.toBeInTheDocument();
    expect(
      screen.queryByText("OAuth2 client credentials (M2M)")
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Continue with API key/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Continue with M2M token/i })
    ).not.toBeInTheDocument();
  });

  it("starts Keycloak PKCE with kc_idp_hint for Entra", async () => {
    vi.stubEnv("NEXT_PUBLIC_SSO_PROVIDERS", "microsoft,github,google");
    renderLogin();
    await userEvent.click(
      screen.getByRole("button", { name: "Sign in with Microsoft Entra" })
    );
    expect(signIn).toHaveBeenCalledWith(
      "keycloak",
      { redirectTo: "/dashboard" },
      { kc_idp_hint: "microsoft" }
    );
  });
});
