import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";
import { HypermeshEnrollPage } from "@/app/dashboard/hypermesh/enroll/enroll-page";
import { GatewayAuthSync } from "@/components/gateway-auth-sync";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { HYPERMESH_MARKETPLACE_TENANT_ID } from "@/lib/hypermesh-marketplace";
import { TENANT_STORAGE_KEY, TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
const GW_BASE = process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://127.0.0.1:8000";
const KEYS_BASE =
  process.env.NEXT_PUBLIC_API_KEYS_SERVICE_URL ?? "http://127.0.0.1:8007";

const nav = {
  pathname: "/dashboard/hypermesh/enroll",
};

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "renter@test.hyperme.sh" }, accessToken: "keycloak-jwt" },
    status: "authenticated",
  }),
}));

function stubPortalControls(overrides: Record<string, unknown>) {
  server.use(
    http.get(`${USER_BASE}/api/v1/me/portal-controls`, () =>
      HttpResponse.json({
        org_admin: false,
        groups: [],
        can_invite_members: false,
        can_assign_group: false,
        can_mint_keys: false,
        can_checkout: false,
        can_see_host_status: false,
        can_see_leases: false,
        can_use_ir_door: false,
        can_export_ir_receipts: false,
        ...overrides,
      })
    )
  );
}

function renderEnroll() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <GatewayAuthSync>
            <HypermeshAppShell>
              <HypermeshEnrollPage />
            </HypermeshAppShell>
          </GatewayAuthSync>
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("Hypermesh get-started enrollment", () => {
  afterEach(() => {
    cleanup();
    localStorage.removeItem(TENANT_STORAGE_KEY);
    nav.pathname = "/dashboard/hypermesh/enroll";
  });

  it("keeps Keycloak as the only login and does not fake a wallet bind", async () => {
    stubPortalControls({ groups: ["renter"], can_checkout: true, can_see_leases: true });
    renderEnroll();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Get started$/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/Signed in with Panopticon Keycloak/i)).toBeInTheDocument();
    expect(screen.getByText("renter@test.hyperme.sh")).toBeInTheDocument();
    expect(
      screen.getByText(/Wallet bind is not available on this plane yet/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/No fake bind/i)).toBeInTheDocument();
    expect(screen.getByText(/Email is not a signer/i)).toBeInTheDocument();
    expect(screen.queryByText(/bind route/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/not in the repo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/route is missing/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/wallet bound/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/0x[a-fA-F0-9]{40}/)).not.toBeInTheDocument();
    expect(screen.queryByText(/password grant/i)).not.toBeInTheDocument();
    expect(screen.queryByText(HYPERMESH_MARKETPLACE_TENANT_ID)).not.toBeInTheDocument();
    expect(
      screen.queryByText("00000000-0000-0000-0000-000000000001")
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /enroll token/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/SociACL/i)).not.toBeInTheDocument();
  });

  it("selects the in-tree marketplace tenant and reports a tenant session", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      groups: ["renter"],
      can_checkout: true,
      can_see_leases: true,
      can_mint_keys: true,
    });
    localStorage.removeItem(TENANT_STORAGE_KEY);
    renderEnroll();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Use marketplace tenant/i })
      ).toBeInTheDocument();
    });
    expect(screen.queryByText(HYPERMESH_MARKETPLACE_TENANT_ID)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Use marketplace tenant/i }));
    await waitFor(() => {
      expect(screen.getByText(/Tenant session ready/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(HYPERMESH_MARKETPLACE_TENANT_ID)).not.toBeInTheDocument();
    expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBe(
      HYPERMESH_MARKETPLACE_TENANT_ID
    );
  });

  it("shows the switch-tenant membership 403 without inventing a join", async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${GW_BASE}/auth/switch-tenant`, () =>
        HttpResponse.json(
          { error: "Not a member of this tenant" },
          { status: 403 }
        )
      )
    );
    stubPortalControls({});
    renderEnroll();
    await user.click(screen.getByRole("button", { name: /Use marketplace tenant/i }));
    await waitFor(() => {
      expect(screen.getByText("Not a member of this tenant")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Tenant session ready/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /POST \/api\/v1\/users/i })).not.toBeInTheDocument();
  });

  it("shows held renter grants and mints a renter key after tenant session", async () => {
    const user = userEvent.setup();
    stubPortalControls({
      groups: ["renter"],
      can_checkout: true,
      can_see_leases: true,
      can_mint_keys: true,
    });
    let minted: Record<string, unknown> | undefined;
    server.use(
      http.post(`${KEYS_BASE}/api/v1/api-keys`, async ({ request }) => {
        minted = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0009",
            name: "renter-cli",
            key_prefix: "rk_live",
            purpose: "renter",
            api_key: "rk_live.secret-once",
            revoked_at: null,
          },
          { status: 201 }
        );
      })
    );
    renderEnroll();
    await user.click(screen.getByRole("button", { name: /Use marketplace tenant/i }));
    await waitFor(() => {
      expect(screen.getByText(/Tenant session ready/i)).toBeInTheDocument();
    });
    const grantTable = screen.getByRole("table");
    expect(grantTable).toHaveTextContent("Renter");
    expect(grantTable).toHaveTextContent("yes");
    expect(
      screen.getByText("Host organization membership").closest("tr")
    ).toHaveTextContent("no");
    expect(screen.getByText("Org admin").closest("tr")).toHaveTextContent("no");
    await user.click(screen.getByRole("button", { name: /Mint renter key/i }));
    await waitFor(() => {
      expect(screen.getByText(/rk_live.secret-once/)).toBeInTheDocument();
    });
    expect(minted?.purpose).toBe("renter");
  });
});
