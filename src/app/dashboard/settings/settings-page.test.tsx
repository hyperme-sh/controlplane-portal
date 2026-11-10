import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SettingsPage } from "@/app/dashboard/settings/settings-page";
import HypermeshAccountPage from "@/app/dashboard/hypermesh/account/page";
import { TenantSessionProvider } from "@/components/tenant-session-context";
import { getEdgeAuthSnapshot, setGatewayAuthSnapshot } from "@/lib/edge-openapi";
import { hypermeshPortalDestination } from "@/lib/hypermesh-navigation";
import {
  API_KEY_STORAGE_KEY,
  AUTH_MODE_KEY,
  AuthTransportProvider,
} from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const GW_BASE = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "tok" },
    status: "authenticated",
  }),
}));

function renderPage(page: ReactNode = <SettingsPage />) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          {page}
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("SettingsPage", () => {
  beforeEach(() => {
    sessionStorage.removeItem(AUTH_MODE_KEY);
    sessionStorage.removeItem(API_KEY_STORAGE_KEY);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    sessionStorage.removeItem(AUTH_MODE_KEY);
    sessionStorage.removeItem(API_KEY_STORAGE_KEY);
  });

  it("does not offer unsupported model preference writes in a scoped console", async () => {
    vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
    vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", "00000000-0000-0000-0000-000000000001");
    renderPage();
    expect(screen.getByText("Model preferences are unavailable in this console.")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Preferred AI model/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save preferred model/i })).not.toBeInTheDocument();
  });

  it("explains a scope without a tenant profile without substituting an account", async () => {
    vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
    vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", "00000000-0000-0000-0000-000000000001");
    const userBase = process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
    server.use(http.get(`${userBase}/api/v1/me/profile`, () => HttpResponse.json({ detail: "Active tenant profile unavailable" }, { status: 404 })));
    renderPage();
    await waitFor(() => expect(screen.getByText("No tenant profile is available in this scope.")).toBeInTheDocument());
  });

  it.each([200, 404])("renders the scoped profile result (%s) on the public Settings destination", async status => {
    const tenantId = "00000000-0000-0000-0000-000000000001";
    const accessToken = "scoped-profile-fixture";
    vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
    vi.stubEnv("NEXT_PUBLIC_LOGIN_TENANT_ID", tenantId);
    expect(hypermeshPortalDestination("portal.test.hyperme.sh", "/dashboard/settings")).toBe("/dashboard/hypermesh/account");
    const userBase = process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
    const presented: { authorization: string | null; tenant: string | null }[] = [];
    server.use(http.get(`${userBase}/api/v1/me/profile`, ({ request }) => {
      presented.push({ authorization: request.headers.get("Authorization"), tenant: request.headers.get("X-Tenant-ID") });
      return status === 404 ? HttpResponse.json({ detail: "No active profile" }, { status }) : HttpResponse.json({
        id: "persisted-tenant-profile", tenant_id: tenantId, first_name: "Tenant", last_name: "Member",
        email: "profile@example.invalid", is_active: true,
      });
    }));
    const before = getEdgeAuthSnapshot();
    setGatewayAuthSnapshot({ mode: "oidc", accessToken, apiKey: null, tenantId, tokenKind: "tenant_session" });
    try {
      renderPage(<TenantSessionProvider value={{ accessToken, tokenKind: "tenant_session", switchError: null, switching: false, refresh: () => {} }}>
        <HypermeshAccountPage />
      </TenantSessionProvider>);
      expect(await screen.findByText(status === 404 ? "No tenant profile is available in this scope." : "persisted-tenant-profile")).toBeInTheDocument();
      expect(presented).toEqual([{ authorization: `Bearer ${accessToken}`, tenant: tenantId }]);
      expect(screen.queryByRole("button", { name: "Save preferred model" })).not.toBeInTheDocument();
    } finally {
      setGatewayAuthSnapshot(before);
    }
  });

  it("shows tenant, auth mode, account, and app_configuration (MSW)", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    });
    expect(screen.getByText("OIDC (Keycloak)")).toBeInTheDocument();
    expect(screen.getByText("fsrapp.com")).toBeInTheDocument();
    expect(screen.getByText("development")).toBeInTheDocument();
    expect(
      screen.getByText("00000000-0000-0000-0000-000000000001")
    ).toBeInTheDocument();
    expect(screen.getByText("admin")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Keycloak account/i })).toHaveAttribute(
      "href",
      "http://localhost:8081/realms/controlplane/account"
    );
    expect(screen.getByRole("link", { name: /MFA \/ signing-in/i })).toBeInTheDocument();
    expect(
      screen.getByText(/No saved preferences yet/i)
    ).toBeInTheDocument();
  });

  it("shows empty states when configuration has no tenant or SSO", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    });
    expect(screen.getByText(/^None$/)).toBeInTheDocument();
    expect(screen.getByText("None configured")).toBeInTheDocument();
    expect(screen.getByText(/^—$/)).toBeInTheDocument();
  });

  it("shows an error when /account/me fails", async () => {
    server.use(
      http.get(`${GW_BASE}/api/v1/account/me`, () =>
        HttpResponse.json({ error: "nope" }, { status: 500 })
      )
    );
    renderPage();
    await waitFor(() => {
      expect(
        screen.getByText("Account details could not be loaded.")
      ).toBeInTheDocument();
    });
    expect(screen.getByText("fsrapp.com")).toBeInTheDocument();
  });

  it("shows an error when app_configuration fails", async () => {
    server.use(
      http.get(`${GW_BASE}/api/v1/app_configuration/`, () =>
        HttpResponse.json({ error: "nope" }, { status: 502 })
      )
    );
    renderPage();
    await waitFor(() => {
      expect(
        screen.getByText("Could not load app_configuration.")
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText("Could not load preferences from app_configuration.")
    ).toBeInTheDocument();
  });

  it("persists preferred AI model via the existing control-plane edge API", async () => {
    let savedPath = "";
    server.use(
      http.get(`${GW_BASE}/api/v1/app_configuration/`, () =>
        HttpResponse.json({
          is_multi_tenant_enabled: true,
          multi_tenancy_strategy: "shared",
          host_main_domain: "fsrapp.com",
          is_user_logged_in: true,
          user_preferences: {
            user_id: "11111111-1111-1111-1111-111111111111",
            preferences: { model_name: "gpt-4o-mini", passkey_enabled: false },
          },
          current_tenant: {
            id: "00000000-0000-0000-0000-000000000001",
            name: "Demo",
            subdomain: "demo.fsrapp.com",
            is_active: true,
            custom_domain: null,
            custom_domain_status: "failed",
            features: [],
            subscription_id: null,
            created_at: "2020-01-01T00:00:00Z",
            updated_at: "2020-01-01T00:00:00Z",
          },
          environment: "development",
          enabled_sso_providers: ["github"],
          branding: { id: "b1", tenant_id: "t", app_name: "Spanopticon" },
        })
      ),
      http.put(
        `${GW_BASE}/api/v1/ai/set_model_preference/:model_name`,
        ({ request }) => {
          savedPath = new URL(request.url).pathname;
          return new HttpResponse(null, { status: 204 });
        }
      )
    );
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => {
      expect(screen.getByDisplayValue("gpt-4o-mini")).toBeInTheDocument();
    });
    expect(screen.getByText("passkey_enabled")).toBeInTheDocument();
    expect(screen.getByText("Spanopticon")).toBeInTheDocument();
    expect(screen.getByText("github")).toBeInTheDocument();
    const input = screen.getByLabelText(/Preferred AI model/i);
    await user.clear(input);
    await user.type(input, "llama3");
    await user.click(
      screen.getByRole("button", { name: /Save preferred model/i })
    );
    await waitFor(() => {
      expect(savedPath).toBe("/api/v1/ai/set_model_preference/llama3");
    });
  });

  it("clears leftover API-key storage and still shows Keycloak account links", async () => {
    sessionStorage.setItem(AUTH_MODE_KEY, "api_key");
    sessionStorage.setItem(API_KEY_STORAGE_KEY, "prefix.secret");
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("OIDC (Keycloak)")).toBeInTheDocument();
    });
    expect(sessionStorage.getItem(API_KEY_STORAGE_KEY)).toBeNull();
    expect(
      screen.getByRole("link", { name: /Keycloak account/i })
    ).toBeInTheDocument();
    expect(screen.queryByText("API key")).not.toBeInTheDocument();
  });
});
