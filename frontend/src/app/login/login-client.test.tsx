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

const FORBIDDEN_COPY = [
  "Control plane",
  "README",
  "kc_idp_hint",
  "X-Api-Key",
  "sessionStorage",
  "JWT",
  "OIDC",
  "PKCE",
  "infra/keycloak",
  "IdP lock",
  "purpose=service",
];

function visibleCopy(): string {
  return document.body.textContent ?? "";
}

function expectNoOpsCopy() {
  const text = visibleCopy();
  for (const forbidden of FORBIDDEN_COPY) {
    expect(text).not.toContain(forbidden);
  }
}

function expectNoEqualWeightMachineControls() {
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
  expect(
    screen.queryByRole("button", { name: /API \/ machine access/i })
  ).not.toBeInTheDocument();
}

describe("LoginClient", () => {
  it("shows Entra, GitHub, and Google as the human choices when brokers are set", () => {
    vi.stubEnv("NEXT_PUBLIC_SSO_PROVIDERS", "microsoft,github,google");
    renderLogin();

    expect(screen.getByText("Sign in")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Sign in to open your Hypermesh desk — catalog, leases, and host tools/i
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in with Keycloak" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Microsoft Entra" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with GitHub" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Google" })
    ).toBeInTheDocument();

    const enroll = screen.getByRole("link", { name: /Get started/i });
    expect(enroll).toHaveAttribute("href", "/dashboard/hypermesh/enroll");

    const machine = screen.getByRole("link", { name: "API / machine access" });
    expect(machine.tagName).toBe("A");
    expect(machine).toHaveAttribute(
      "href",
      "https://github.com/FyberLabs/panopticon/blob/main/docs/phase3-auth-flows.md"
    );

    expectNoOpsCopy();
    expectNoEqualWeightMachineControls();
  });

  it("starts Keycloak PKCE with an invisible kc_idp_hint for each broker", async () => {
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
    expect(visibleCopy()).not.toContain("kc_idp_hint");
  });

  it("falls back to one Sign in that starts Keycloak PKCE without a hint", async () => {
    vi.stubEnv("NEXT_PUBLIC_SSO_PROVIDERS", "");
    renderLogin();

    expect(
      screen.queryByRole("button", { name: "Sign in with Keycloak" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in with Microsoft Entra" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in with GitHub" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in with Google" })
    ).not.toBeInTheDocument();

    const submit = screen.getByRole("button", { name: "Sign in" });
    expect(submit).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Get started/i })
    ).toHaveAttribute("href", "/dashboard/hypermesh/enroll");

    expectNoOpsCopy();
    expectNoEqualWeightMachineControls();

    await userEvent.click(submit);
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledWith(
      "keycloak",
      { redirectTo: "/dashboard" },
      undefined
    );
    expect(signIn.mock.calls[0][2]).toBeUndefined();
  });
});
