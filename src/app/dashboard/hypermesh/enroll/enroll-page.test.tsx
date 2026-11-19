import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";
import { HypermeshEnrollPage } from "@/app/dashboard/hypermesh/enroll/enroll-page";
import { EdgeAuthSync } from "@/components/edge-auth-sync";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { HOST_ORG_STORAGE_KEY } from "@/lib/hypermesh-host-org";
import { HYPERMESH_MARKETPLACE_TENANT_ID } from "@/test/marketplace-fixture";
import { TENANT_STORAGE_KEY, TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
const GW_BASE = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
const KEYS_BASE =
  process.env.NEXT_PUBLIC_API_KEYS_SERVICE_URL ?? "http://127.0.0.1:8007";

const WALLET = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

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

function stubEthereum() {
  const ethereum = {
    request: vi.fn(async ({ method }: { method: string; params?: unknown[] }) => {
      if (method === "eth_requestAccounts") return [WALLET];
      if (method === "eth_chainId") return "0x1";
      if (method === "personal_sign") return "0xsigned";
      throw new Error(`unexpected ${method}`);
    }),
  };
  Object.defineProperty(window, "ethereum", {
    configurable: true,
    writable: true,
    value: ethereum,
  });
  return ethereum;
}

function renderEnroll() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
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
    localStorage.removeItem(TENANT_STORAGE_KEY);
    sessionStorage.removeItem(HOST_ORG_STORAGE_KEY);
    nav.pathname = "/dashboard/hypermesh/enroll";
    nav.search = "";
    nav.replace.mockClear();
    Reflect.deleteProperty(window, "ethereum");
  });

  it("keeps Keycloak as the only login and offers a real wallet bind", async () => {
    stubPortalControls({ groups: ["renter"], can_checkout: true, can_see_leases: true });
    renderEnroll();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Get started$/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/does not move to production/i)).toBeInTheDocument();
    expect(screen.getByText(/Signed in as/i)).toBeInTheDocument();
    expect(screen.getAllByText("renter@test.hyperme.sh").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Bind wallet/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Join as a renter/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Join as a host/i })).toBeEnabled();
    expect(screen.queryByRole("checkbox", { name: /org admin/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Email is not a signer/i)).toBeInTheDocument();
    expect(screen.queryByText(/not available/i)).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Wallet" })).queryByText(/unavailable/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Install Hypermesh on your host" })).not.toBeInTheDocument();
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

  it("binds the wallet through nonce then bind and does not fake bound:true", async () => {
    const user = userEvent.setup();
    const ethereum = stubEthereum();
    let nonceAuth: string | null = null;
    let bindAuth: string | null = null;
    let nonceBody: Record<string, unknown> | undefined;
    let bindBody: Record<string, unknown> | undefined;
    server.use(
      http.post(`${GW_BASE}/auth/siwe/nonce`, async ({ request }) => {
        nonceAuth = request.headers.get("authorization");
        nonceBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          nonce: "siwe-nonce-1",
          issued_at: "2026-01-01T00:00:00Z",
          domain: "localhost",
          uri: "http://localhost",
          statement: "Bind this wallet to the identified Keycloak person.",
          version: "1",
          chain_id: 1,
          message: `localhost wants you to sign in with your Ethereum account:\n${WALLET}`,
        });
      }),
      http.post(`${GW_BASE}/auth/siwe/bind`, async ({ request }) => {
        bindAuth = request.headers.get("authorization");
        bindBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          keycloak_sub: "kc-sub",
          email: "renter@test.hyperme.sh",
          wallet_address: WALLET,
          bound: true,
        });
      })
    );
    stubPortalControls({ groups: ["renter"], can_checkout: true });
    renderEnroll();
    await user.click(screen.getByRole("button", { name: /Bind wallet/i }));
    await waitFor(() => {
      expect(screen.getByText(/Wallet bound to this account/i)).toBeInTheDocument();
    });
    expect(screen.getByText(WALLET)).toBeInTheDocument();
    expect(nonceAuth).toBe("Bearer keycloak-jwt");
    expect(bindAuth).toBe("Bearer keycloak-jwt");
    expect(nonceBody).toEqual({ address: WALLET, chain_id: 1 });
    expect(bindBody).toEqual({
      message: `localhost wants you to sign in with your Ethereum account:\n${WALLET}`,
      signature: "0xsigned",
    });
    expect(ethereum.request).toHaveBeenCalledWith({ method: "eth_requestAccounts" });
    expect(ethereum.request).toHaveBeenCalledWith({
      method: "personal_sign",
      params: [
        `localhost wants you to sign in with your Ethereum account:\n${WALLET}`,
        WALLET,
      ],
    });
  });

  it("shows the bind server error and still lets checkout reach a tenant session", async () => {
    const user = userEvent.setup();
    stubEthereum();
    let grantedAfterBindFailure = false;
    let grantTenantHeader: string | null = "unset";
    let grantBodyAfterBindFailure: Record<string, unknown> | undefined;
    server.use(
      http.post(`${GW_BASE}/auth/siwe/bind`, () =>
        HttpResponse.json({ detail: "signature does not recover" }, { status: 400 })
      ),
      http.post(`${GW_BASE}/auth/enrollment/grant`, async ({ request }) => {
        grantedAfterBindFailure = true;
        grantTenantHeader = request.headers.get("x-tenant-id");
        grantBodyAfterBindFailure = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          granted: ["renter"],
          refused: [],
          wallet_address: null,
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
      })
    );
    stubPortalControls({
      groups: ["renter"],
      can_checkout: true,
      can_see_leases: true,
    });
    renderEnroll();
    await user.click(screen.getByRole("button", { name: /Bind wallet/i }));
    await waitFor(() => {
      expect(screen.getByText("signature does not recover")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Wallet bound to this account/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/bound:true/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Join as a renter/i }));
    await waitFor(() => {
      expect(screen.getByText(/Tenant session ready/i)).toBeInTheDocument();
    });
    expect(grantedAfterBindFailure).toBe(true);
    expect(grantTenantHeader).toBeNull();
    expect(grantBodyAfterBindFailure).toEqual({
      tenant_id: HYPERMESH_MARKETPLACE_TENANT_ID,
    });
    expect(grantBodyAfterBindFailure).not.toHaveProperty("held_roles");
    expect(screen.getByText("signature does not recover")).toBeInTheDocument();
    expect(screen.queryByText(HYPERMESH_MARKETPLACE_TENANT_ID)).not.toBeInTheDocument();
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
          wallet_address: null,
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
    });
    expect(grantBody).not.toHaveProperty("held_roles");
    expect(postedUsers).toBe(false);
    expect(postedTenants).toBe(false);
    expect(screen.queryByText(marketplaceTenantId)).not.toBeInTheDocument();
    expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBe(
      marketplaceTenantId
    );
  });

  it.each([
    "/dashboard/hypermesh/host",
    "/dashboard/hypermesh/host/approve/1e93e48f-707b-4cdb-aea2-7606e98900d7",
  ])("waits for host joining before returning to %s", async (approval) => {
    nav.search = `as=host&next=${encodeURIComponent(approval)}`;
    const user = userEvent.setup();
    let grantBody: Record<string, unknown> | undefined;
    server.use(
      http.post(`${GW_BASE}/auth/enrollment/grant`, async ({ request }) => {
        grantBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          granted: ["host", "renter"],
          refused: [],
          wallet_address: null,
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
    expect(sessionStorage.getItem(HOST_ORG_STORAGE_KEY)).toBe(
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0008"
    );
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
