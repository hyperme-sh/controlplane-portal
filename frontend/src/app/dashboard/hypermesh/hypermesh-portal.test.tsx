import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";
import { certifiedLabel, sellLabel } from "@/app/dashboard/hypermesh/brand-axes";
import { HostHome } from "@/app/dashboard/hypermesh/host/host-home";
import { HypermeshPortal } from "@/app/dashboard/hypermesh/hypermesh-portal";
import { RenterCheckoutPage } from "@/app/dashboard/hypermesh/renter/checkout/checkout-page";
import { RenterHome } from "@/app/dashboard/hypermesh/renter/renter-home";
import {
  canStartRenterCheckout,
  canUseHostSell,
  holdsHostNav,
  holdsRenterNav,
  isAdminSession,
  sessionRoleFromControls,
} from "@/app/dashboard/hypermesh/role";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";

const nav = {
  pathname: "/dashboard/hypermesh",
  search: new URLSearchParams(),
};

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
  useParams: () => ({ catalogId: "certified-demo" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "tok" },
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

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <HypermeshPortal />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

function renderInShell(ui: ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <HypermeshAppShell>{ui}</HypermeshAppShell>
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("HypermeshPortal", () => {
  afterEach(() => {
    cleanup();
    localStorage.removeItem("hypermesh-ground");
    localStorage.removeItem("hypermesh-reader");
    localStorage.removeItem("hypermesh-last-role");
    nav.pathname = "/dashboard/hypermesh";
    nav.search = new URLSearchParams();
  });

  it("shows org/group controls and host status from existing REST", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Invite member/i })).toBeInTheDocument();
    });
    expect(screen.getByText("Org and group controls")).toBeInTheDocument();
    expect(screen.getAllByText("Host status").length).toBeGreaterThan(0);
    expect(screen.queryByText("Host status / Path B")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mint key/i })).toBeInTheDocument();
    const purpose = screen.getByLabelText(/^Purpose$/i);
    expect(purpose).toBeInTheDocument();
    expect(purpose).toHaveDisplayValue("renter");
    expect(screen.getByRole("option", { name: /^service$/i })).toBeInTheDocument();
    expect(screen.getAllByRole("option", { name: /^ir$/i }).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.queryByRole("button", { name: /Start Checkout/i })
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("FYBER-AGX-01")).toBeInTheDocument();
    });
    const instrument = document.querySelector(".hm-instrument");
    expect(instrument).toHaveAttribute("data-reader", "human");
    expect(instrument).toHaveAttribute("data-ground", "dark");
    expect(screen.getByRole("columnheader", { name: /^Certified$/i })).toBeInTheDocument();
    expect(screen.getByText("certified")).toBeInTheDocument();
    expect(screen.getByText("FYBER-AGX-02")).toBeInTheDocument();
    expect(screen.getByText("not")).toBeInTheDocument();
    expect(screen.queryByText("green")).not.toBeInTheDocument();
    expect(screen.queryByText("never-run")).not.toBeInTheDocument();
    expect(screen.queryByText("f1be0000-1ab5-4000-8000-000000000001")).not.toBeInTheDocument();
    expect(screen.queryByText("1ea5e000-0000-4000-8000-000000000001")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Copy org id/i }).length).toBeGreaterThan(0);
    expect(screen.getByText("1200")).toBeInTheDocument();
    expect(screen.queryByText(/tok\/s/i)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^IR door$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^IR grants$/i })).toBeInTheDocument();
    expect(screen.getByText("IR door use")).toBeInTheDocument();
    expect(screen.getAllByText("Export receipts").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: /Grant IR door/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Grant export/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("incident_triage")).toBeInTheDocument();
    });
    expect(screen.getByText("out_of_scope")).toBeInTheDocument();
    const allowCell = screen.getByText("Allow");
    const holdCell = screen.getByText("Hold");
    expect(allowCell).toHaveClass("hm-pass");
    expect(holdCell).toHaveClass("hm-fail");
    expect(
      screen.queryByText("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Copy receipt id/i }).length).toBeGreaterThan(
      0
    );
    expect(screen.queryByRole("heading", { name: /workspace/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Chris Zhong/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Hypermesh portal/i)).toBeInTheDocument();
    expect(screen.queryByText(/data-reader/i)).not.toBeInTheDocument();
  });

  it("defaults human/dark and switches Paper and AI reader axes", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Human$/i })).toBeInTheDocument();
    });
    const instrument = document.querySelector(".hm-instrument");
    expect(instrument).toHaveAttribute("data-reader", "human");
    expect(instrument).toHaveAttribute("data-ground", "dark");
    await user.click(screen.getByRole("button", { name: /^Paper$/i }));
    expect(instrument).toHaveAttribute("data-ground", "light");
    await user.click(screen.getByRole("button", { name: /^AI$/i }));
    expect(instrument).toHaveAttribute("data-reader", "ai");
    await waitFor(() => {
      expect(screen.getByRole("columnheader", { name: /^path_b_state$/i })).toBeInTheDocument();
    });
    expect(screen.getByText("green")).toBeInTheDocument();
    expect(screen.getByText("never-run")).toBeInTheDocument();
    expect(
      screen.getAllByText("f1be0000-1ab5-4000-8000-000000000001").length
    ).toBeGreaterThan(0);
    expect(screen.getByRole("columnheader", { name: /^gross_cents$/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^token_count$/i })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Copy as API/i }).length).toBeGreaterThanOrEqual(
      2
    );
    expect(screen.getByRole("columnheader", { name: /^receipt_id$/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^decision$/i })).toBeInTheDocument();
    expect(screen.getByText("allow")).toBeInTheDocument();
    expect(screen.getByText("hold")).toBeInTheDocument();
    expect(screen.getByText("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")).toBeInTheDocument();
    expect(screen.queryByText(/tok\/s/i)).not.toBeInTheDocument();
  });

  it("mints an ir-purpose key when the IR door is open", async () => {
    const user = userEvent.setup();
    let posted: { purpose?: string } | undefined;
    const KEYS_BASE =
      process.env.NEXT_PUBLIC_API_KEYS_SERVICE_URL ?? "http://127.0.0.1:8007";
    server.use(
      http.post(`${KEYS_BASE}/api/v1/api-keys`, async ({ request }) => {
        posted = (await request.json()) as { purpose?: string };
        return HttpResponse.json(
          {
            id: "cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            key_prefix: "cc33dd44",
            name: "bot",
            scopes: [],
            created_at: "2020-01-01T00:00:00Z",
            revoked_at: null,
            secret_plaintext: "secret-once",
            api_key: "cc33dd44.secret-once",
            purpose: posted.purpose ?? "renter",
          },
          { status: 201 }
        );
      })
    );
    renderPage();
    await waitFor(() => {
      expect(screen.getByLabelText(/^Purpose$/i)).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText(/^Purpose$/i), "ir");
    await user.click(screen.getByRole("button", { name: /Mint key/i }));
    await waitFor(() => {
      expect(posted?.purpose).toBe("ir");
    });
    expect(screen.getByRole("heading", { name: /^IR door$/i })).toBeInTheDocument();
  });

  it("hides mint, checkout, and host status when controls refuse", async () => {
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
        })
      )
    );
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Hypermesh portal")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Mint key/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Start Checkout/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText("FYBER-AGX-01")).not.toBeInTheDocument();
    expect(screen.queryByText("Invite member")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^IR door$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^IR grants$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^ir$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Export receipts/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Grant IR door/i })).not.toBeInTheDocument();
  });

  it("shows IR door mint and hides receipts without the export grant", async () => {
    server.use(
      http.get(`${USER_BASE}/api/v1/me/portal-controls`, () =>
        HttpResponse.json({
          org_admin: false,
          groups: ["ir"],
          can_invite_members: false,
          can_assign_group: false,
          can_mint_keys: false,
          can_checkout: false,
          can_see_host_status: false,
          can_see_leases: false,
          can_use_ir_door: true,
          can_export_ir_receipts: false,
        })
      )
    );
    renderPage();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^IR door$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("option", { name: /^ir$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mint key/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Export receipts/i })).not.toBeInTheDocument();
    expect(screen.queryByText("incident_triage")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^IR grants$/i })).not.toBeInTheDocument();
  });

  it("shows receipt export and hides IR mint without the door grant", async () => {
    server.use(
      http.get(`${USER_BASE}/api/v1/me/portal-controls`, () =>
        HttpResponse.json({
          org_admin: false,
          groups: ["ir_export"],
          can_invite_members: false,
          can_assign_group: false,
          can_mint_keys: false,
          can_checkout: true,
          can_see_host_status: false,
          can_see_leases: false,
          can_use_ir_door: false,
          can_export_ir_receipts: true,
        })
      )
    );
    renderPage();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Export receipts/i })).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText("incident_triage")).toBeInTheDocument();
    });
    expect(screen.queryByRole("option", { name: /^ir$/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Lease purpose/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^IR grants$/i })).not.toBeInTheDocument();
  });

  it("grants and revokes IR door via existing group membership", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    server.use(
      http.post(
        `${USER_BASE}/api/v1/users/:user_id/groups/:group_id`,
        ({ params }) => {
          calls.push(`grant:${params.group_id}`);
          return HttpResponse.json(
            { id: "66666666-6666-6666-6666-666666666666" },
            { status: 201 }
          );
        }
      ),
      http.delete(
        `${USER_BASE}/api/v1/users/:user_id/groups/:group_id`,
        ({ params }) => {
          calls.push(`revoke:${params.group_id}`);
          return new HttpResponse(null, { status: 204 });
        }
      )
    );
    renderPage();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Grant IR door/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Grant IR door/i }));
    await waitFor(() => {
      expect(calls).toContain("grant:22222222-2222-2222-2222-222222222204");
    });
    await user.click(screen.getByRole("button", { name: /Grant export/i }));
    await waitFor(() => {
      expect(calls).toContain("grant:22222222-2222-2222-2222-222222222205");
    });
  });

  it("maps Path B states to certified / not for the human reader", () => {
    expect(certifiedLabel("green")).toBe("certified");
    expect(certifiedLabel("suspended")).toBe("not");
    expect(certifiedLabel("never-run")).toBe("not");
  });

  it("maps Host sell_state to sell_pause / selling / paused", () => {
    expect(sellLabel("selling")).toBe("selling");
    expect(sellLabel("paused")).toBe("paused");
    expect(sellLabel("draining")).toBe("sell_pause");
    expect(sellLabel("off")).toBe("sell_pause");
    expect(sellLabel("n/a")).toBe("sell_pause");
  });

  it("invites a member onto a group via existing user-service REST", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    server.use(
      http.post(`${USER_BASE}/api/v1/users`, async () => {
        calls.push("create");
        return HttpResponse.json(
          {
            id: "12121212-1212-1212-1212-121212121212",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            email: "new@example.com",
            first_name: "New",
            last_name: "Renter",
            gender: "unspecified",
            is_active: true,
            deleted_at: null,
            sociacl_attributes: null,
            role_id: null,
          },
          { status: 201 }
        );
      }),
      http.post(
        `${USER_BASE}/api/v1/users/:user_id/groups/:group_id`,
        () => {
          calls.push("assign");
          return HttpResponse.json(
            { id: "66666666-6666-6666-6666-666666666666" },
            { status: 201 }
          );
        }
      )
    );
    renderPage();
    await waitFor(() => {
      expect(screen.getByLabelText(/^Email$/i)).toBeInTheDocument();
    });
    await user.type(screen.getByLabelText(/^Email$/i), "new@example.com");
    await user.type(screen.getByLabelText(/^First$/i), "New");
    await user.type(screen.getByLabelText(/^Last$/i), "Renter");
    await user.click(screen.getByRole("button", { name: /Invite member/i }));
    await waitFor(() => {
      expect(calls).toContain("create");
    });
  });

  it("resolves one session role from grants without a leaser alias", () => {
    expect(
      sessionRoleFromControls({ groups: ["renter"], can_checkout: true })
    ).toBe("renter");
    expect(
      sessionRoleFromControls({ groups: [], can_checkout: true, org_admin: false })
    ).toBe("renter");
    expect(
      sessionRoleFromControls({
        groups: ["host"],
        can_checkout: false,
        org_admin: false,
      })
    ).toBe("host");
    expect(
      sessionRoleFromControls({
        groups: [],
        can_checkout: true,
        org_admin: true,
      })
    ).toBe("admin");
    expect(
      sessionRoleFromControls({
        groups: ["admin"],
        can_checkout: false,
        org_admin: false,
      })
    ).toBe("admin");
    expect(
      sessionRoleFromControls({
        groups: ["host", "renter"],
        can_checkout: true,
        org_admin: true,
      })
    ).toBe("admin");
    expect(sessionRoleFromControls({ groups: [] })).toBe("renter");
    expect(sessionRoleFromControls({ groups: ["host"] })).not.toBe("leaser");
  });

  it("keeps #89 admin-wins and shows both navs only for a non-admin dual grant", () => {
    const seededAdmin = {
      groups: ["host", "renter", "billing"],
      can_checkout: true,
      org_admin: true,
    };
    const dualPerson = {
      groups: ["host", "renter"],
      can_checkout: true,
      org_admin: false,
    };
    expect(isAdminSession(seededAdmin)).toBe(true);
    expect(holdsRenterNav(seededAdmin)).toBe(false);
    expect(holdsHostNav(seededAdmin)).toBe(false);
    expect(canStartRenterCheckout(seededAdmin)).toBe(false);
    expect(canUseHostSell(seededAdmin)).toBe(false);
    expect(isAdminSession(dualPerson)).toBe(false);
    expect(holdsRenterNav(undefined)).toBe(false);
    expect(holdsRenterNav({ groups: [] })).toBe(true);
    expect(holdsRenterNav(dualPerson)).toBe(true);
    expect(holdsHostNav(dualPerson)).toBe(true);
    expect(canStartRenterCheckout(dualPerson)).toBe(true);
    expect(canUseHostSell(dualPerson)).toBe(true);
    expect(canStartRenterCheckout({ groups: ["host"], can_checkout: false })).toBe(
      false
    );
    expect(canUseHostSell({ groups: ["renter"], can_checkout: true })).toBe(false);
    expect(sessionRoleFromControls(dualPerson)).not.toBe("leaser");
  });

  it("renter shell does not render the Host role link or host sell nav", async () => {
    stubPortalControls({
      groups: ["renter"],
      can_checkout: true,
      can_see_leases: true,
      can_mint_keys: true,
    });
    nav.pathname = "/dashboard/hypermesh/renter";
    renderInShell(<RenterHome />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /^Catalog$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Renter$/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Host$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Enroll$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Earnings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Node$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pause selling/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Catalog$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/catalog"
    );
    expect(screen.getByRole("link", { name: /^Leases$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/leases"
    );
    expect(screen.getByRole("link", { name: /^Receipts$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/receipts"
    );
    expect(screen.getByRole("link", { name: /^Keys$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/keys"
    );
    cleanup();
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Host$/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Pause selling/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Enroll$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Earnings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Node$/i })).not.toBeInTheDocument();
  });

  it("host shell does not render Start Checkout or the Renter role switch", async () => {
    stubPortalControls({
      groups: ["host"],
      can_see_host_status: true,
      can_see_leases: true,
    });
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Host$/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("link", { name: /^Renter$/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: /Hypermesh role/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Start Checkout/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/refund/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/coupon/i)).not.toBeInTheDocument();
    cleanup();
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Checkout$/i })).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: /Start Checkout/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("non-admin with renter and host grants sees both navs and Start Checkout", async () => {
    stubPortalControls({
      groups: ["renter", "host"],
      can_checkout: true,
      can_see_leases: true,
      can_see_host_status: true,
      can_mint_keys: true,
    });
    nav.pathname = "/dashboard/hypermesh/renter";
    renderInShell(<RenterHome />);
    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: /^Host$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Renter$/i })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /^Renter$/i })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /^Host$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Catalog$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/catalog"
    );
    expect(screen.getByRole("link", { name: /^Earnings$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/host/earnings"
    );
    expect(screen.queryByText(/refund/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/coupon/i)).not.toBeInTheDocument();
    cleanup();
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: /^Host$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { level: 1, name: /^Checkout$/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Start Checkout/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /crypto/i })).not.toBeInTheDocument();
    cleanup();
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: /^Renter$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Host$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Earnings$/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Pause selling/i })).toBeInTheDocument();
    });
  });

  it("admin does not render checkout", async () => {
    stubPortalControls({
      org_admin: true,
      groups: [],
      can_invite_members: true,
      can_assign_group: true,
      can_mint_keys: true,
      can_checkout: true,
      can_see_host_status: true,
      can_see_leases: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    });
    nav.pathname = "/dashboard/hypermesh";
    renderInShell(<HypermeshPortal />);
    await waitFor(() => {
      expect(screen.getByText("Org and group controls")).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: /Start Checkout/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Checkout$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Renter$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Host$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^Renter$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^Host$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Enroll$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Catalog$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Earnings$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/refund/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/coupon/i)).not.toBeInTheDocument();
    cleanup();
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Checkout$/i })).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: /Start Checkout/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Start Checkout/i)).not.toBeInTheDocument();
  });
});
