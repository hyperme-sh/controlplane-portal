import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DashboardShell } from "@/app/dashboard/dashboard-shell";
import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";
import { certifiedLabel, sellLabel, tunnelLabel } from "@/app/dashboard/hypermesh/brand-axes";
import { HostHome } from "@/app/dashboard/hypermesh/host/host-home";
import { HypermeshPortal } from "@/app/dashboard/hypermesh/hypermesh-portal";
import { RenterCheckoutPage } from "@/app/dashboard/hypermesh/renter/checkout/checkout-page";
import { RenterHome } from "@/app/dashboard/hypermesh/renter/renter-home";
import {
  CHECKOUT_ADMIN_HOLD_COPY,
  CHECKOUT_NEEDS_RENTER_GRANT_COPY,
  canStartRenterCheckout,
  canUseHostSell,
  checkoutHoldCopy,
  portalGrantsFromControls,
  showAiuditorNav,
  showHostNav,
  showRenterNav,
} from "@/app/dashboard/hypermesh/role";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const networkScope = vi.hoisted(() => ({ selected: false }));
vi.mock("@/components/configured-scope-sync", async importOriginal => ({
  ...await importOriginal<typeof import("@/components/configured-scope-sync")>(),
  useSelectedNetworkAdministration: () => networkScope.selected,
}));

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
          <DashboardShell><HypermeshAppShell>{ui}</HypermeshAppShell></DashboardShell>
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("HypermeshPortal", () => {
  it("mounts the tenant directory only in selected network administration", async () => {
    stubPortalControls({});
    const view = renderPage();
    expect(screen.queryByRole("region", { name: "Tenant directory" })).toBeNull();
    view.unmount();
    networkScope.selected = true;
    renderPage();
    expect(await screen.findByRole("region", { name: "Tenant directory" })).toBeInTheDocument();
    expect(screen.getByText("Joined (all time)")).toBeInTheDocument();
  });
  it("reports failed lease loads instead of inventing empty results", async () => {
    stubPortalControls({ groups: ["host", "renter"], can_checkout: true, can_see_leases: true, can_see_host_status: true });
    const gateway = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
    server.use(
      http.get(`${gateway}/api/v1/hypermesh/leases`, () => new HttpResponse(null, { status: 503 })),
    );
    renderPage();
    expect(await screen.findByRole("button", { name: "Retry leases" })).toBeInTheDocument();
    expect(screen.queryByText(/^No leases/)).not.toBeInTheDocument();
  });
  afterEach(() => {
    networkScope.selected = false;
    cleanup();
    localStorage.removeItem("hypermesh-ground");
    localStorage.removeItem("hypermesh-reader");
    localStorage.removeItem("hypermesh-last-role");
    nav.pathname = "/dashboard/hypermesh";
    nav.search = new URLSearchParams();
  });

  it("shows the existing flows on one desk and reuses Get started", async () => {
    stubPortalControls({
      groups: ["host", "renter"],
      can_checkout: true,
      can_see_leases: true,
      can_see_host_status: true,
      can_mint_keys: true,
    });
    renderPage();
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Open Get started/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Overview$/i })).toBeInTheDocument();
    expect(screen.getByText("Hypermesh portal")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open Get started/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/enroll"
    );
    expect(screen.getByRole("heading", { name: /Model and host/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open catalog/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/catalog"
    );
    expect(screen.getByRole("link", { name: /Open hosts/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/hosts"
    );
    expect(screen.getByRole("link", { name: /^Your Model$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/hardware"
    );
    expect(screen.getByRole("link", { name: /Open enroll/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/host/enroll"
    );
    expect(screen.getByRole("heading", { name: /Pay/i })).toBeInTheDocument();
    expect(
      screen.getByText(/Pay with crypto through Stripe when available/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/payment-service converts/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        /The system converted that Stripe cash to USDC and allocated it to the lease contract/i
      )
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/allocated/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /convert/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /crypto/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /USDC checkout/i })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Lease and billing/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Copy billing record id/i })).toBeInTheDocument();
    });
    expect(screen.getAllByText("12.00 USDC").length).toBeGreaterThan(0);
    expect(screen.queryByText("net_usdc_atoms")).not.toBeInTheDocument();
    expect(screen.queryByText(/usdc pubkey/i)).not.toBeInTheDocument();
    expect(screen.queryByText("00000000-0000-0000-0000-000000000001")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Org and group/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Invite member/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^IR door$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/claims inbox/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/rating/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/network-admin/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Bind wallet/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Use marketplace tenant/i })
    ).not.toBeInTheDocument();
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
      expect(screen.getByText("b1110000-0000-4000-8000-000000000001")).toBeInTheDocument();
    });
  });

  it("stacks renter and host grants instead of hiding one role", () => {
    expect(
      portalGrantsFromControls({
        groups: ["host", "renter"],
        can_checkout: true,
        can_see_host_status: true,
      })
    ).toEqual({ renter: true, host: true, admin: false });
    expect(
      showRenterNav({
        groups: ["host", "renter"],
        can_checkout: true,
        can_see_host_status: true,
      })
    ).toBe(true);
    expect(
      showHostNav({
        groups: ["host", "renter"],
        can_checkout: true,
        can_see_host_status: true,
      })
    ).toBe(true);
    expect(
      canStartRenterCheckout({
        can_checkout: true,
      })
    ).toBe(true);
    expect(
      canUseHostSell({
        groups: ["host", "renter"],
        can_see_host_status: true,
      })
    ).toBe(true);
    expect(
      canUseHostSell({
        can_see_host_status: true,
      })
    ).toBe(false);
    expect(
      showHostNav({
        can_see_host_status: true,
      })
    ).toBe(false);
    expect(
      portalGrantsFromControls({
        groups: ["host", "renter"],
        can_checkout: true,
        org_admin: true,
      })
    ).toEqual({ renter: true, host: true, admin: true });
    expect(
      canStartRenterCheckout({
        can_checkout: true,
        org_admin: true,
        groups: ["renter", "host"],
      })
    ).toBe(false);
    expect(
      canStartRenterCheckout({
        can_checkout: true,
        groups: ["admin", "renter"],
      })
    ).toBe(false);
    expect(
      showRenterNav({
        org_admin: true,
        groups: ["renter", "host"],
        can_checkout: true,
      })
    ).toBe(false);
    expect(
      showHostNav({
        org_admin: true,
        groups: ["host"],
        can_see_host_status: true,
      })
    ).toBe(false);
    expect(
      canUseHostSell({
        groups: ["host"],
        org_admin: true,
        can_see_host_status: true,
      })
    ).toBe(false);
    expect(portalGrantsFromControls({ groups: [] })).toEqual({
      renter: false,
      host: false,
      admin: false,
    });
    expect(showRenterNav({ groups: [] })).toBe(true);
    expect(showHostNav({ groups: ["host"] })).toBe(true);
    expect(showRenterNav({ groups: ["host"] })).toBe(false);
    expect(showAiuditorNav({ org_admin: true })).toBe(true);
    expect(showAiuditorNav({ can_use_ir_door: true })).toBe(true);
    expect(showAiuditorNav({ can_export_ir_receipts: true })).toBe(true);
    expect(showAiuditorNav({ groups: ["renter"], can_checkout: true })).toBe(
      false
    );
    expect(canStartRenterCheckout({ can_checkout: false })).toBe(false);
    expect(checkoutHoldCopy({ can_checkout: true })).toBeNull();
    expect(
      checkoutHoldCopy({
        can_checkout: true,
        org_admin: true,
        groups: ["renter", "host"],
      })
    ).toBe(CHECKOUT_ADMIN_HOLD_COPY);
    expect(
      checkoutHoldCopy({
        can_checkout: true,
        groups: ["admin", "renter"],
      })
    ).toBe(CHECKOUT_ADMIN_HOLD_COPY);
    expect(checkoutHoldCopy({ can_checkout: false })).toBe(
      CHECKOUT_NEEDS_RENTER_GRANT_COPY
    );
    expect(checkoutHoldCopy({ groups: ["host"] })).toBe(
      CHECKOUT_NEEDS_RENTER_GRANT_COPY
    );
  });

  it("maps host certification states to certified / not for the human reader", () => {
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

  it("maps tunnel posture without printing WireGuard material", () => {
    expect(tunnelLabel({ tunnel_status: "none" })).toBe("not allocated");
    expect(tunnelLabel({})).toBe("not allocated");
    expect(
      tunnelLabel({
        tunnel_status: "allocated",
        tunnel_peer_set: false,
        tunnel_ack_applied: false,
      })
    ).toBe("peer missing");
    expect(
      tunnelLabel({
        tunnel_status: "allocated",
        tunnel_peer_set: true,
        tunnel_ack_applied: false,
      })
    ).toBe("waiting on the box");
    expect(
      tunnelLabel({
        tunnel_status: "allocated",
        tunnel_peer_set: true,
        tunnel_ack_applied: true,
      })
    ).toBe("applied");
    expect(
      tunnelLabel({
        tunnel_status: "revoked",
        tunnel_peer_set: true,
        tunnel_ack_applied: true,
      })
    ).toBe("revoked");
  });

  it("shows both renter and host nav when the person holds both", async () => {
    stubPortalControls({
      groups: ["host", "renter"],
      can_checkout: true,
      can_see_leases: true,
      can_see_host_status: true,
      can_mint_keys: true,
    });
    nav.pathname = "/dashboard/hypermesh";
    renderInShell(<HypermeshPortal />);
    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: /^Host$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Overview$/i })).toBeInTheDocument();
    expect(await screen.findByRole("navigation", { name: /^Rent$/i })).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: /^Rent$/i }).querySelector('a[href="/dashboard/hypermesh/renter/catalog"]')
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Enroll$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/host/enroll"
    );
    expect(screen.getByRole("link", { name: /^Earnings$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Performance$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/performance"
    );
    expect(screen.getByRole("heading", { name: /^Host$/i })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^AIuditor$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /Hypermesh role/i })).not.toBeInTheDocument();
  });

  it("renter-only shell does not render host sell nav", async () => {
    stubPortalControls({
      groups: ["renter"],
      can_checkout: true,
      can_see_leases: true,
      can_mint_keys: true,
    });
    nav.pathname = "/dashboard/hypermesh/renter";
    renderInShell(<RenterHome />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Renter$/i })).toBeInTheDocument();
    });
    expect(await screen.findByRole("navigation", { name: /^Rent$/i })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^Host$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^AIuditor$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Enroll$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Earnings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Node$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Performance$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pause selling/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Catalog$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/catalog"
    );
  });

  it("host-only shell does not render the lease button", async () => {
    stubPortalControls({
      groups: ["host"],
      can_see_host_status: true,
      can_see_leases: true,
    });
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: /^Host$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Host$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Performance$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/performance"
    );
    expect(screen.queryByRole("navigation", { name: /^Rent$/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Open USDC lease/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/refund/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/coupon/i)).not.toBeInTheDocument();
    cleanup();
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Lease$/i })).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: /Open USDC lease/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByText(CHECKOUT_NEEDS_RENTER_GRANT_COPY)).toBeInTheDocument();
    expect(screen.queryByText(CHECKOUT_ADMIN_HOLD_COPY)).not.toBeInTheDocument();
  });

  it("seeded admin does not see renter or host nav or the lease button", async () => {
    stubPortalControls({
      org_admin: true,
      groups: ["renter", "host"],
      can_invite_members: true,
      can_assign_group: true,
      can_mint_keys: true,
      can_checkout: true,
      can_see_host_status: true,
      can_see_leases: true,
    });
    nav.pathname = "/dashboard/hypermesh";
    renderInShell(<HypermeshPortal />);
    await waitFor(() => {
      expect(screen.getByText("Admin")).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Overview$/i })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^Rent$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^Host$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^AIuditor$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^AIuditor$/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor"
    );
    expect(screen.queryByRole("link", { name: /^Catalog$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Enroll$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Performance$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Open USDC lease/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Invite member/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/refund/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/coupon/i)).not.toBeInTheDocument();
    expect(screen.getByText(CHECKOUT_ADMIN_HOLD_COPY)).toBeInTheDocument();
    expect(
      screen.queryByText(CHECKOUT_NEEDS_RENTER_GRANT_COPY)
    ).not.toBeInTheDocument();
    cleanup();
    stubPortalControls({
      org_admin: true,
      groups: ["renter", "host"],
      can_invite_members: true,
      can_assign_group: true,
      can_mint_keys: true,
      can_checkout: true,
      can_see_host_status: true,
      can_see_leases: true,
    });
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByText(CHECKOUT_ADMIN_HOLD_COPY)).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: /Open USDC lease/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(
      screen.queryByText(CHECKOUT_NEEDS_RENTER_GRANT_COPY)
    ).not.toBeInTheDocument();
  });
});
