import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";
import { HypermeshEnrollPage } from "@/app/dashboard/hypermesh/enroll/enroll-page";
import { EdgeAuthSync } from "@/components/edge-auth-sync";
import { portalControlsQueryKey } from "@/hooks/use-portal-controls";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { HYPERMESH_MARKETPLACE_TENANT_ID } from "@/test/marketplace-fixture";
import { TENANT_STORAGE_KEY, TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
const GW_BASE = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
const KEYS_BASE =
  process.env.NEXT_PUBLIC_API_KEYS_SERVICE_URL ?? "http://127.0.0.1:8007";

const nav = {
  pathname: "/dashboard/hypermesh/enroll",
  search: "",
  replace: vi.fn(),
};

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
  useParams: () => ({}),
  useRouter: () => ({ push: vi.fn(), replace: nav.replace }),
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

function renderEnroll(qc = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
})) {
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <EdgeAuthSync>
            <HypermeshAppShell>
              <HypermeshEnrollPage />
            </HypermeshAppShell>
          </EdgeAuthSync>
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("Hypermesh get-started enrollment", () => {
  it("keeps enrollment disabled when discovery fails", async () => {
    server.use(http.get(`${GW_BASE}/auth/enrollment/marketplace`, () => new HttpResponse(null, {status: 503})));
    renderEnroll();
    expect(await screen.findByText("Marketplace enrollment is unavailable.")).toBeInTheDocument();
    expect(screen.getByRole("button", {name: /Join as a renter/i})).toBeDisabled();
    expect(screen.getByRole("button", {name: /Join as a host/i})).toBeDisabled();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    localStorage.removeItem(TENANT_STORAGE_KEY);
    vi.unstubAllGlobals();
    nav.pathname = "/dashboard/hypermesh/enroll";
    nav.search = "";
    nav.replace.mockClear();
  });

  it.each(["renter", "host"])("omits the test account warning for production %s enrollment", async role => {
    vi.stubEnv("NEXT_PUBLIC_KEYCLOAK_ISSUER", "https://auth.hyperme.sh/realms/controlplane");
    nav.search = `as=${role}`;
    stubPortalControls({});
    renderEnroll();
    expect(await screen.findByRole("heading", { name: role === "host" ? "Host a box" : "Rent" })).toBeInTheDocument();
    expect(screen.queryByText(/does not move to production/i)).not.toBeInTheDocument();
  });

  it("does not offer another tenant's permissions on marketplace enrollment", async () => {
    const other = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    localStorage.setItem(TENANT_STORAGE_KEY, other);
    const permissions = { groups: ["host", "renter"], can_mint_keys: true, org_admin: true };
    stubPortalControls(permissions);
    const qc = new QueryClient();
    const key = portalControlsQueryKey(other);
    renderEnroll(qc);
    await waitFor(() => expect(qc.getQueryData(key)).toMatchObject(permissions));
    expect(screen.getByText(/Marketplace permissions appear/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Enroll a host" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mint renter key" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join as a renter" })).toBeEnabled();
  });

  it("keeps host setup unavailable when switching to the marketplace fails", async () => {
    const user = userEvent.setup();
    stubPortalControls({});
    server.use(http.post(`${GW_BASE}/auth/switch-tenant`, () =>
      HttpResponse.json({ error: "Marketplace switch failed" }, { status: 403 })
    ));
    renderEnroll();
    const join = screen.getByRole("button", { name: "Join as a host" });
    await waitFor(() => expect(join).toBeEnabled());
    await user.click(join);
    await screen.findByText("Marketplace switch failed");
    expect(screen.queryByRole("link", { name: "Enroll a host" })).not.toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("offers ordinary Keycloak enrollment without wallet binding", async () => {
    vi.stubEnv("NEXT_PUBLIC_KEYCLOAK_ISSUER", "https://auth.test.hyperme.sh/realms/controlplane");
    stubPortalControls({ groups: ["renter"], can_checkout: true, can_see_leases: true });
    renderEnroll();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Get started$/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/does not move to production/i)).toBeInTheDocument();
    expect(screen.getByText(/Signed in as/i)).toBeInTheDocument();
    expect(screen.getAllByText("renter@test.hyperme.sh").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Bind wallet/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Join as a renter/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Join as a host/i })).toBeEnabled();
    expect(screen.queryByRole("checkbox", { name: /org admin/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/not available/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Install Hypermesh on your host" })).not.toBeInTheDocument();
    expect(screen.queryByText(/bind route/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/not in the repo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/route is missing/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/0x[a-fA-F0-9]{40}/)).not.toBeInTheDocument();
    expect(screen.queryByText(/password grant/i)).not.toBeInTheDocument();
    expect(screen.queryByText(HYPERMESH_MARKETPLACE_TENANT_ID)).not.toBeInTheDocument();
    expect(
      screen.queryByText("00000000-0000-0000-0000-000000000001")
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /enroll token/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/SociACL/i)).not.toBeInTheDocument();
  });

  it.each([HYPERMESH_MARKETPLACE_TENANT_ID, "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"])("selects configured marketplace %s via grant then switch-tenant", async (marketplaceTenantId) => {
    const user = userEvent.setup();
    let grantAuth: string | null = null;
    let grantTenantHeader: string | null = null;
    let grantBody: Record<string, unknown> | undefined;
    let postedUsers = false;
    let postedTenants = false;
    server.use(
      http.get(`${GW_BASE}/auth/enrollment/marketplace`, () => HttpResponse.json({tenant_id: marketplaceTenantId})),
      http.post(`${GW_BASE}/auth/enrollment/grant`, async ({ request }) => {
        grantAuth = request.headers.get("authorization");
        grantTenantHeader = request.headers.get("x-tenant-id");
        grantBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          granted: ["renter"],
          refused: [],
          device_enrolled: false,
          renter: {
            tenant_membership: true,
            group: "renter",
            api_key_prefix: "enroll",
            can_checkout: true,
            can_see_leases: true,
            can_mint_keys: true,
          },
          host: null,
          org_admin: null,
        });
      }),
      http.post(`${USER_BASE}/api/v1/users`, () => {
        postedUsers = true;
        return HttpResponse.json({ error: "unexpected" }, { status: 500 });
      }),
      http.post(`${GW_BASE}/api/v1/tenants/`, () => {
        postedTenants = true;
        return HttpResponse.json({ error: "unexpected" }, { status: 500 });
      })
    );
    stubPortalControls({
      groups: ["renter", "host"],
      can_checkout: true,
      can_see_leases: true,
      can_see_host_status: true,
      can_mint_keys: true,
      org_admin: true,
    });
    localStorage.removeItem(TENANT_STORAGE_KEY);
    renderEnroll();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Join as a renter/i })
      ).toBeEnabled();
    });
    expect(screen.queryByText(marketplaceTenantId)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Join as a renter/i }));
    await waitFor(() => {
      expect(screen.getByText(/Tenant session ready/i)).toBeInTheDocument();
    });
    expect(grantAuth).toBe("Bearer keycloak-jwt");
    expect(grantTenantHeader).toBeNull();
    expect(grantBody).toEqual({
      tenant_id: marketplaceTenantId,
      held_roles: ["renter"],
    });
    expect(postedUsers).toBe(false);
    expect(postedTenants).toBe(false);
    expect(screen.queryByText(marketplaceTenantId)).not.toBeInTheDocument();
    expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBe(
      marketplaceTenantId
    );
  });

  it("keeps the catalog link separate from the requested renter page", async () => {
    const destination = "/dashboard/hypermesh/renter/hardware";
    nav.search = `as=renter&next=${encodeURIComponent(destination)}`;
    stubPortalControls({ groups: ["renter"], can_checkout: true });
    localStorage.setItem(TENANT_STORAGE_KEY, HYPERMESH_MARKETPLACE_TENANT_ID);
    renderEnroll();
    expect(screen.getByText(/Finish joining to continue/i)).toBeInTheDocument();
    expect(screen.queryByText(/host installation/i)).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Open the catalog" })).toHaveAttribute(
      "href", "/dashboard/hypermesh/renter/catalog"
    );
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(destination));
  });

  it.each([
    "/dashboard/hypermesh/host",
    "/dashboard/hypermesh/host/approve/1e93e48f-707b-4cdb-aea2-7606e98900d7",
  ])("waits for host joining before returning to %s", async (approval) => {
    const write = vi.fn(() => { throw new DOMException("Storage full", "QuotaExceededError"); });
    vi.stubGlobal("sessionStorage", { getItem: () => null, removeItem: vi.fn(), setItem: write });
    nav.search = `as=host&next=${encodeURIComponent(approval)}`;
    const user = userEvent.setup();
    let grantBody: Record<string, unknown> | undefined;
    server.use(
      http.post(`${GW_BASE}/auth/enrollment/grant`, async ({ request }) => {
        grantBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          granted: ["host", "renter"],
          refused: [],
          device_enrolled: false,
          renter: {
            tenant_membership: true,
            group: "renter",
            api_key_prefix: "enroll",
            can_checkout: true,
            can_see_leases: true,
            can_mint_keys: true,
          },
          host: {
            organization_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0008",
            group: "host",
            device_enrolled: false,
          },
          org_admin: null,
        });
      })
    );
    stubPortalControls({
      groups: ["renter"],
      can_checkout: true,
      can_see_leases: true,
    });
    localStorage.setItem(TENANT_STORAGE_KEY, HYPERMESH_MARKETPLACE_TENANT_ID);
    renderEnroll();
    expect(screen.queryByRole("heading", { name: "API key" })).not.toBeInTheDocument();
    expect(screen.getByText(/host installation still requires your explicit approval/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/Tenant session ready/i)).toBeInTheDocument());
    expect(nav.replace).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /Join as a host/i }));
    await waitFor(() => {
      expect(screen.getByText(/Tenant session ready/i)).toBeInTheDocument();
    });
    expect(grantBody).toEqual({
      tenant_id: HYPERMESH_MARKETPLACE_TENANT_ID,
      held_roles: ["renter", "host"],
    });
    expect((grantBody?.held_roles as string[] | undefined)?.includes("org_admin")).toBe(
      false
    );
    expect(screen.queryByText(HYPERMESH_MARKETPLACE_TENANT_ID)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Enroll a host/i })).toHaveAttribute(
      "href",
      approval
    );
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(approval));
    expect(write).not.toHaveBeenCalledWith("hypermesh.host_org_id", expect.anything());
  });

  it.each([
    ["host", [], "Host"],
    ["renter", [], "Renter"],
  ] as const)("stays on enrollment when the service refuses %s", async (role, granted, label) => {
    nav.search = `as=${role}&next=/dashboard/hypermesh/${role}`;
    const user = userEvent.setup();
    server.use(http.post(`${GW_BASE}/auth/enrollment/grant`, () =>
      HttpResponse.json({ granted, refused: [role], host: null })
    ));
    stubPortalControls({});
    renderEnroll();
    const join = screen.getByRole("button", { name: `Join as a ${role}` });
    await waitFor(() => expect(join).toBeEnabled());
    await user.click(join);
    expect(await screen.findByText(`${label} access was not granted for this account.`)).toBeInTheDocument();
    expect(join).toBeEnabled();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Sign in again" })).not.toBeInTheDocument();
  });

  it.each([true, false])("refreshes partial renter access without leaving enrollment (marketplace active: %s)", async active => {
    const tenant = active ? HYPERMESH_MARKETPLACE_TENANT_ID : "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    localStorage.setItem(TENANT_STORAGE_KEY, tenant);
    nav.search = "as=renter&next=/dashboard/hypermesh/renter/catalog";
    const user = userEvent.setup();
    stubPortalControls({});
    server.use(http.post(`${GW_BASE}/auth/enrollment/grant`, () => {
      stubPortalControls({ groups: ["renter"], can_checkout: true });
      return HttpResponse.json({ granted: ["renter"], refused: ["host"], host: null });
    }));
    const qc = new QueryClient();
    renderEnroll(qc);
    await waitFor(() => expect(qc.getQueryData(portalControlsQueryKey(tenant))).toMatchObject({ groups: [] }));
    const join = screen.getByRole("button", { name: "Join as a host" });
    await waitFor(() => expect(join).toBeEnabled());
    await user.click(join);
    await screen.findByText("Host access was not granted for this account. Renter access was granted.");
    if (active) {
      await screen.findByRole("link", { name: "Open the catalog" });
      expect(screen.getByText("Renter").closest("tr")).toHaveTextContent("yes");
    } else {
      expect(screen.queryByRole("link", { name: "Open the catalog" })).not.toBeInTheDocument();
    }
    expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBe(tenant);
    expect(screen.queryByRole("button", { name: "Sign in again" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Enroll a host" })).not.toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("does not infer renter access from a host-only grant", async () => {
    const user = userEvent.setup();
    server.use(http.post(`${GW_BASE}/auth/enrollment/grant`, () =>
      HttpResponse.json({ granted: ["host"], refused: ["renter"], host: { organization_id: "fixture-org" } })
    ));
    stubPortalControls({});
    renderEnroll();
    const join = screen.getByRole("button", { name: "Join as a host" });
    await waitFor(() => expect(join).toBeEnabled());
    await user.click(join);
    await screen.findByText(/Tenant session ready/i);
    expect(screen.getByRole("link", { name: "Enroll a host" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open the catalog" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join as a renter" })).toBeEnabled();
  });

  it("shows the grant server error without inventing a users or tenants POST", async () => {
    const user = userEvent.setup();
    let postedUsers = false;
    let postedTenants = false;
    server.use(
      http.post(`${GW_BASE}/auth/enrollment/grant`, () =>
        HttpResponse.json({ detail: "identified person has no email" }, { status: 400 })
      ),
      http.post(`${USER_BASE}/api/v1/users`, () => {
        postedUsers = true;
        return HttpResponse.json({ error: "unexpected" }, { status: 500 });
      }),
      http.post(`${GW_BASE}/api/v1/tenants/`, () => {
        postedTenants = true;
        return HttpResponse.json({ error: "unexpected" }, { status: 500 });
      })
    );
    stubPortalControls({});
    renderEnroll();
    await user.click(screen.getByRole("button", { name: /Join as a renter/i }));
    await waitFor(() => {
      expect(screen.getByText("identified person has no email")).toBeInTheDocument();
    });
    expect(postedUsers).toBe(false);
    expect(postedTenants).toBe(false);
    expect(screen.queryByRole("button", { name: /POST \/api\/v1\/users/i })).not.toBeInTheDocument();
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
    await user.click(screen.getByRole("button", { name: /Join as a renter/i }));
    await waitFor(() => {
      expect(screen.getByText("Not a member of this tenant")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Tenant session ready/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /POST \/api\/v1\/users/i })).not.toBeInTheDocument();
  });

  it("returns to the Hypermesh overview once renter enrollment is ready", async () => {
    const user = userEvent.setup();
    nav.search = "as=renter&next=%2Fdashboard%2Fhypermesh";
    stubPortalControls({});
    renderEnroll();
    const join = await screen.findByRole("button", { name: /Join as a renter/i });
    await waitFor(() => expect(join).toBeEnabled());
    expect(nav.replace).not.toHaveBeenCalled();
    await user.click(join);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/dashboard/hypermesh"));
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
    await user.click(screen.getByRole("button", { name: /Join as a renter/i }));
    await waitFor(() => {
      expect(screen.getByText(/Tenant session ready/i)).toBeInTheDocument();
    });
    const grantTable = await screen.findByRole("table");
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
