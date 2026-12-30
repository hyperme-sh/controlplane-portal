// These component tests isolate catalog/host rules; scope transport has separate contract tests.
vi.mock("@/hooks/use-accounting", () => ({
  useAccountingCapabilities: (enabled = true) => ({
    scope: { enabled: true },
    data: enabled ? {units: ["milliseconds"], operations: ["reserve"], checkout: false} : undefined,
  }),
  useAccountingBalances: () => ({capabilities:{scope:{enabled:false}}}),
}));
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LeaseAccountingEntry } from "@/app/dashboard/hypermesh/components/renter-panels";
import type { ComponentProps } from "react";

import { DashboardShell } from "@/app/dashboard/dashboard-shell";
import { HypermeshAppShell, TestPlaneBanner } from "@/app/dashboard/hypermesh/app-shell";
import { HostAuditPage } from "@/app/dashboard/hypermesh/host/audit/audit-page";
import { HostEarningsPage } from "@/app/dashboard/hypermesh/host/earnings/earnings-page";
import { HostEnrollPage } from "@/app/dashboard/hypermesh/host/enroll/enroll-page";
import { HostHome } from "@/app/dashboard/hypermesh/host/host-home";
import { HostNodePage } from "@/app/dashboard/hypermesh/host/node/node-page";
import { HypermeshPortal } from "@/app/dashboard/hypermesh/hypermesh-portal";
import { RenterAccessPage } from "@/app/dashboard/hypermesh/renter/access/access-page";
import { RenterCatalogPage } from "@/app/dashboard/hypermesh/renter/catalog/catalog-page";
import { RenterCheckoutPage } from "@/app/dashboard/hypermesh/renter/checkout/checkout-page";
import { RenterReceiptsPage } from "@/app/dashboard/hypermesh/renter/receipts/receipts-page";
import { RenterKeysPage } from "@/app/dashboard/hypermesh/renter/keys/keys-page";
import { RenterLeaseDetailPage } from "@/app/dashboard/hypermesh/renter/leases/lease-detail-page";
import { RenterLeasesPage } from "@/app/dashboard/hypermesh/renter/leases/leases-page";
import { RenterHardwarePage } from "@/app/dashboard/hypermesh/renter/hardware/hardware-page";
import { RenterHome } from "@/app/dashboard/hypermesh/renter/renter-home";
import { RenterHostsPage } from "@/app/dashboard/hypermesh/renter/hosts/hosts-page";
import { EdgeAuthSync } from "@/components/edge-auth-sync";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { setGatewayAuthSnapshot } from "@/lib/edge-openapi";
import { HOST_ORG_STORAGE_KEY } from "@/lib/hypermesh-host-org";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const GW_BASE = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
const PAY_BASE =
  process.env.NEXT_PUBLIC_PAYMENT_SERVICE_URL ?? "http://127.0.0.1:8003";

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

const HOST_SESSION = {
  groups: ["host"],
  can_see_host_status: true,
  can_see_leases: true,
};

const RENTER_SESSION = {
  groups: ["renter"],
  can_checkout: true,
  can_see_leases: true,
  can_mint_keys: true,
};

const nav = {
  pathname: "/dashboard/hypermesh/renter",
  search: new URLSearchParams(),
};

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
  useParams: () => ({ catalogId: "llama-3.1-8b-q4", id: "1ea5e000-0000-4000-8000-000000000001" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "tok" },
    status: "authenticated",
  }),
}));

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

describe("Hypermesh MVP shell and renter/host", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    localStorage.removeItem("hypermesh-ground");
    localStorage.removeItem("hypermesh-reader");
    localStorage.removeItem("hypermesh-last-role");
    sessionStorage.removeItem(HOST_ORG_STORAGE_KEY);
    nav.pathname = "/dashboard/hypermesh/renter";
    nav.search = new URLSearchParams();
    setGatewayAuthSnapshot({
      mode: "oidc",
      accessToken: null,
      apiKey: null,
      tenantId: null,
      tokenKind: "none",
    });
  });

  it("keeps embedded provider actions out of lease accounting", () => {
    renderInShell(<LeaseAccountingEntry lease={{status:"offered"} as ComponentProps<typeof LeaseAccountingEntry>["lease"]} />);
    expect(screen.getByRole("heading",{name:"Lease accounting"})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:/Pay with/i})).not.toBeInTheDocument();
  });

  it("locks host selection until the reservation request completes", async () => {
    stubPortalControls(RENTER_SESSION);
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const posted = vi.fn(async () => { await pending; return HttpResponse.json({detail:"refused"},{status:409}); });
    server.use(http.post(`${GW_BASE}/api/v1/hypermesh/leases`,posted));
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    const user=userEvent.setup();
    await user.click(await screen.findByRole("radio",{name:"agx-large a6400000"}));
    await user.click(screen.getByRole("button",{name:"Reserve lease"}));
    try {
      await waitFor(()=>expect(posted).toHaveBeenCalledTimes(1));
      for(const radio of screen.getAllByRole("radio"))expect(radio).toBeDisabled();
      await user.click(screen.getByRole("radio",{name:"agx-large c1a55000"}));
      expect(screen.getByRole("button",{name:"Reserve lease"})).toBeDisabled();
      expect(posted).toHaveBeenCalledTimes(1);
    } finally { release(); }
    await screen.findByRole("alert");
  });

  it.each([
    "Lease total is below the $0.50 minimum; allowed range is $0.50–$10,000.00 USD",
    "Lease total exceeds the $10,000.00 maximum; allowed range is $0.50–$10,000.00 USD",
    "lease create failed",
  ])("shows checkout refusal: %s", async (detail) => {
    const user = userEvent.setup();
    stubPortalControls(RENTER_SESSION);
    server.use(
      http.get(
        `${PAY_BASE}/api/v1/payments/stripe/stablecoin-checkout/config`,
        () =>
          HttpResponse.json({
            enabled: false,
            currency: "usd",
            minimum_charge_cents: 50,
            maximum_charge_cents: 1000000,
          }),
      ),
      http.post(`${GW_BASE}/api/v1/hypermesh/leases`, () =>
        HttpResponse.json(
          { detail },
          { status: detail.startsWith("Lease total") ? 422 : 503 },
        ),
      ),
    );
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    expect(screen.queryByText(/Stripe crypto payments accept a total of/)).not.toBeInTheDocument();
    await user.click(
      await screen.findByRole("radio", { name: "agx-large a6400000" }),
    );
    await user.click(screen.getByRole("button", { name: /Reserve lease/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(detail);
    expect(
      screen.queryByRole("button", { name: /Pay with crypto through Stripe/i }),
    ).not.toBeInTheDocument();
  });

  it("labels TEST without labeling production as a test environment", () => {
    try {
      vi.stubEnv("NEXT_PUBLIC_CPEDGE_URL", "https://api.test.hyperme.sh");
      const view = render(<TestPlaneBanner />);
      expect(screen.getByText("Test environment")).toBeInTheDocument();
      vi.stubEnv("NEXT_PUBLIC_CPEDGE_URL", "https://api.hyperme.sh");
      view.rerender(<TestPlaneBanner />);
      expect(screen.queryByText("Test environment")).not.toBeInTheDocument();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps the Hypermesh shell under /dashboard/hypermesh", async () => {
    nav.pathname = "/dashboard/hypermesh";
    renderInShell(<HypermeshPortal />);
    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: "Workspace actions" })).toBeInTheDocument();
    });

    expect(screen.getByRole("heading", { name: /^Overview$/i })).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: /Hypermesh role/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^Rent$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^Host$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^AIuditor$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^AIuditor$/i })).toHaveAttribute(
      "href",
      "/dashboard/aiuditor"
    );
    const consoleNav = screen.getByRole("complementary", { name: "Console navigation" });
    expect(within(consoleNav).queryByRole("link", { name: /Get started/i })).not.toBeInTheDocument();
    for (const link of screen.queryAllByRole("link", { name: /Get started/i })) {
      expect(link.getAttribute("href")).toMatch(/^\/dashboard\/hypermesh\/enroll/);
    }
    expect(screen.getByRole("link", { name: /^Overview$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh"
    );
    expect(screen.queryByRole("button", { name: /convert/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /crypto/i })).not.toBeInTheDocument();
    expect(document.querySelector(".hm-instrument")).toHaveAttribute("data-reader", "human");
  });

  it("binds PriceLabel from catalog API fields and never hardcodes soft-open prices", async () => {
    nav.pathname = "/dashboard/hypermesh/renter/catalog";
    renderInShell(<RenterCatalogPage />);
    await waitFor(() => {
      expect(screen.getByText("Llama 3.1 8B Instruct Q4_K_M")).toBeInTheDocument();
    });
    expect(screen.getByText("$12.34/hr")).toBeInTheDocument();
    expect(screen.getByText("$0.15/1k tokens")).toBeInTheDocument();
    expect(screen.getByText("Certified demo")).toBeInTheDocument();
    expect(screen.getAllByText("Certified").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Candidate").length).toBeGreaterThan(0);
    expect(screen.queryByText("$8/hr")).not.toBeInTheDocument();
    expect(screen.queryByText("$2/hr")).not.toBeInTheDocument();
    expect(screen.queryByText(/8%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Path B soak/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\bHyperme\b/)).not.toBeInTheDocument();
    const checkout = screen.getByRole("link", { name: /^Checkout$/i });
    expect(checkout).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/checkout/certified-demo"
    );
    expect(checkout.getAttribute("href")).not.toContain("llama-3.1-8b-q4");
  });

  it("refuses Checkout for uncertified catalog rows", async () => {
    stubPortalControls(RENTER_SESSION);
    nav.pathname = "/dashboard/hypermesh/renter/catalog";
    renderInShell(<RenterCatalogPage />);
    await waitFor(() => {
      expect(screen.getByText("Llama 3.1 8B Instruct Q4_K_M")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /^Checkout$/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/checkout/certified-demo"
    );
    expect(
      screen.queryByRole("link", { name: /llama-3.1-8b-q4/i })
    ).not.toBeInTheDocument();
    expect(screen.getByText("Not certified yet — unavailable for lease.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Checkout$/i })?.getAttribute("href")).not.toContain(
      "llama-3.1-8b-q4"
    );
    cleanup();
    nav.pathname = "/dashboard/hypermesh/renter/checkout/llama-3.1-8b-q4";
    renderInShell(<RenterCheckoutPage catalogId="llama-3.1-8b-q4" />);
    await waitFor(() => {
      expect(
        screen.getByText("Not certified yet — unavailable for lease.")
      ).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Reserve lease/i })).not.toBeInTheDocument();
    expect(screen.queryByText("No hosts available.")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("reserves a lease with catalog entry and chosen host without embedded payment", async () => {
    const user = userEvent.setup();
    stubPortalControls(RENTER_SESSION);
    let posted: Record<string, unknown> | undefined;
    let settledPath = "";
    let hostCatalogId: string | null = null;
    let portalDevices = 0;
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/devices`, () => {
        portalDevices += 1;
        return HttpResponse.json([]);
      }),
      http.get(`${GW_BASE}/api/v1/hypermesh/renter/hosts`, ({ request }) => {
        hostCatalogId = new URL(request.url).searchParams.get("catalog_id");
        return HttpResponse.json([
          {
            device_id: "a6400000-0640-4000-8000-000000000001",
            public_label: "agx-large a6400000",
            class_id: "agx-large",
            certified: true,
            online: true,
            sell_state: "selling",
          },
          {
            device_id: "c1a55000-0c1a-4000-8000-000000000003",
            public_label: "agx-large c1a55000",
            class_id: "agx-large",
            certified: true,
            online: false,
            sell_state: "n/a",
          },
        ]);
      }),
      http.post(`${GW_BASE}/api/v1/hypermesh/leases`, async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: "1ea5e000-0000-4000-8000-000000000002",
            kind: "p2_loaded_model",
            status: "offered",
            catalog_id: posted.catalog_id,
            class_id: "agx-large",
            device_id: posted.device_id,
            gross_cents: 1200,
            usage: { token_count: 0, loaded_hours: 0 },
            billing_record_id: "b1110000-0000-4000-8000-000000000002",
            payment_amount_atoms: 12000000,
            payment_test_credit_available: true,
            created_at: "2020-01-02T00:00:00Z",
          },
          { status: 201 }
        );
      }),
      http.post(
        `${PAY_BASE}/api/v1/payments/usdc/lease-payments/:billing_record_id/test-credit`,
        ({ request, params }) => {
          settledPath = new URL(request.url).pathname;
          return HttpResponse.json({
            billing_record_id: String(params.billing_record_id),
            status: "succeeded",
            amount_cents: 1200,
            amount_atoms: 12000000,
            chain_id: 84532,
            test_credit_available: true,
          });
        }
      )
    );
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "agx-large a6400000" })).toBeInTheDocument();
    });
    expect(hostCatalogId).toBe("certified-demo");
    expect(portalDevices).toBe(0);
    expect(screen.getByText("agx-large c1a55000")).toBeInTheDocument();
    expect(screen.getByText("selling")).toBeInTheDocument();
    expect(screen.getByText("sell_pause")).toBeInTheDocument();
    expect(screen.getByText("online")).toBeInTheDocument();
    expect(screen.getByText("offline")).toBeInTheDocument();
    expect(screen.queryByText("n/a")).not.toBeInTheDocument();
    expect(screen.queryByText("FYBER-AGX-01")).not.toBeInTheDocument();
    expect(
      screen.queryByText("a6400000-0640-4000-8000-000000000001")
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reserve lease/i })).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "agx-large a6400000" }));
    await user.click(screen.getByRole("button", { name: /Reserve lease/i }));
    await waitFor(() => {
      expect(posted?.catalog_id).toBe("certified-demo");
    });
    expect(posted?.device_id).toBe("a6400000-0640-4000-8000-000000000001");
    expect(posted?.device_id).not.toBe("agx-large a6400000");
    expect(posted?.kind).toBe("p2_loaded_model");
    expect(posted?.purpose).toBe("renter");
    expect(posted).not.toHaveProperty("price_id");
    expect(posted).not.toHaveProperty("success_url");
    expect(posted).not.toHaveProperty("cancel_url");
    expect(posted?.request_id).toEqual(expect.any(String));
    await screen.findByText("Lease reserved. Organization usage refreshed.");
    expect(screen.queryByRole("button", {name:/Pay with test USDC credit/i})).not.toBeInTheDocument();
    expect(settledPath).toBe("");
  });

  it("reserves quota without requiring a payment provider", async () => {
    const user = userEvent.setup();
    stubPortalControls(RENTER_SESSION);
    server.use(
      http.post(`${GW_BASE}/api/v1/hypermesh/leases`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: "1ea5e000-0000-4000-8000-000000000004",
            kind: "p2_loaded_model",
            status: "offered",
            catalog_id: body.catalog_id,
            class_id: "agx-large",
            device_id: body.device_id,
            gross_cents: 1200,
            usage: { token_count: 0, loaded_hours: 0 },
            created_at: "2020-01-02T00:00:00Z",
            billing_record_id: "b1110000-0000-4000-8000-000000000004",
            payment_amount_atoms: 12000000,
            payment_test_credit_available: false,
          },
          { status: 201 }
        );
      })
    );
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "agx-large a6400000" })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("radio", { name: "agx-large a6400000" }));
    await user.click(screen.getByRole("button", { name: /Reserve lease/i }));
    await waitFor(() => {
      expect(
        screen.getByText("Lease reserved. Organization usage refreshed.")
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: /Pay with test USDC credit/i })
    ).not.toBeInTheDocument();
  });

  it("forwards the tenant-session Authorization header on lease checkout", async () => {
    const user = userEvent.setup();
    stubPortalControls(RENTER_SESSION);
    let authHeader: string | null = null;
    server.use(
      http.post(`${GW_BASE}/api/v1/hypermesh/leases`, async ({ request }) => {
        authHeader = request.headers.get("Authorization");
        const body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: "1ea5e000-0000-4000-8000-000000000002",
            kind: "p2_loaded_model",
            status: "offered",
            catalog_id: body.catalog_id,
            class_id: "agx-large",
            device_id: body.device_id,
            gross_cents: 1200,
            usage: { token_count: 0, loaded_hours: 0 },
            billing_record_id: "b1110000-0000-4000-8000-000000000002",
            payment_amount_atoms: 12000000,
            payment_test_credit_available: true,
            created_at: "2020-01-02T00:00:00Z",
          },
          { status: 201 }
        );
      })
    );
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={qc}>
        <AuthTransportProvider>
          <TenantProvider>
            <EdgeAuthSync>
              <HypermeshAppShell>
                <RenterCheckoutPage catalogId="certified-demo" />
              </HypermeshAppShell>
            </EdgeAuthSync>
          </TenantProvider>
        </AuthTransportProvider>
      </QueryClientProvider>
    );
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "agx-large a6400000" })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("radio", { name: "agx-large a6400000" }));
    await user.click(screen.getByRole("button", { name: /Reserve lease/i }));
    await waitFor(() => {
      expect(authHeader).toBe(
        "Bearer tenant-session:00000000-0000-0000-0000-000000000001"
      );
    });
    expect(authHeader).not.toBe("Bearer tok");
    expect(authHeader).not.toBe("Bearer keycloak-jwt");
  });

  it("does not start Checkout while the snapshot still holds a raw OIDC token", async () => {
    stubPortalControls(RENTER_SESSION);
    let posted = 0;
    server.use(
      http.post(`${GW_BASE}/api/v1/hypermesh/leases`, () => {
        posted += 1;
        return HttpResponse.json({ detail: "should not run" }, { status: 500 });
      })
    );
    setGatewayAuthSnapshot({
      mode: "oidc",
      accessToken: "keycloak-jwt",
      apiKey: null,
      tenantId: "00000000-0000-0000-0000-000000000001",
      tokenKind: "oidc",
    });
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    // Membership queries now wait for a scoped session rather than exposing an auth error.
    expect(screen.queryByText(/tenant-session JWT/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reserve lease/i })).not.toBeInTheDocument();
    expect(posted).toBe(0);
  });

  it("shows renter-safe copy when the chosen host cannot take the lease", async () => {
    const user = userEvent.setup();
    stubPortalControls(RENTER_SESSION);
    server.use(
      http.post(`${GW_BASE}/api/v1/hypermesh/leases`, () =>
        HttpResponse.json(
          { detail: "nothing certified to run this" },
          { status: 422 }
        )
      )
    );
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "agx-large a6400000" })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("radio", { name: "agx-large a6400000" }));
    await user.click(screen.getByRole("button", { name: /Reserve lease/i }));
    await waitFor(() => {
      expect(screen.getByText("That host cannot take this lease.")).toBeInTheDocument();
    });
    expect(screen.queryByText(/nothing certified to run this/i)).not.toBeInTheDocument();
  });

  it("shows empty host copy and no Checkout button when none are listed", async () => {
    stubPortalControls(RENTER_SESSION);
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/renter/hosts`, () =>
        HttpResponse.json([])
      )
    );
    nav.pathname = "/dashboard/hypermesh/renter/checkout/certified-demo";
    renderInShell(<RenterCheckoutPage catalogId="certified-demo" />);
    await waitFor(() => {
      expect(screen.getByText("No hosts available.")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Reserve lease/i })).not.toBeInTheDocument();
  });

  it("lists renter hosts without serial or device id", async () => {
    stubPortalControls(RENTER_SESSION);
    nav.pathname = "/dashboard/hypermesh/renter/hosts";
    renderInShell(<RenterHostsPage />);
    await waitFor(() => {
      expect(screen.getByText("agx-large a6400000")).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Hosts$/i })).toBeInTheDocument();
    expect(screen.getByText("selling")).toBeInTheDocument();
    expect(screen.getByText("online")).toBeInTheDocument();
    expect(screen.queryByText("FYBER-AGX-01")).not.toBeInTheDocument();
    expect(
      screen.queryByText("a6400000-0640-4000-8000-000000000001")
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /Your Model/i })[0]
    ).toHaveAttribute("href", "/dashboard/hypermesh/renter/hardware");
  });

  it.each([undefined, "business", "personal"])("starts a hardware lease with buyer use %s", async (buyerUse) => {
    if (buyerUse) vi.stubEnv("NEXT_PUBLIC_HYPERMESH_CHECKOUT_BUYER_USE", "true");
    const user = userEvent.setup();
    stubPortalControls(RENTER_SESSION);
    let posted: Record<string, unknown> | undefined;
    server.use(
      http.post(`${GW_BASE}/api/v1/hypermesh/leases`, async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: "1ea5e000-0000-4000-8000-000000000003",
            kind: "p1_hardware",
            status: "offered",
            catalog_id: null,
            class_id: posted.class_id,
            device_id: posted.device_id,
            gross_cents: 800,
            usage: { token_count: 0, loaded_hours: 0 },
            billing_record_id: "b1110000-0000-4000-8000-000000000002",
            payment_amount_atoms: 12000000,
            payment_test_credit_available: true,
            created_at: "2020-01-02T00:00:00Z",
          },
          { status: 201 }
        );
      })
    );
    nav.pathname = "/dashboard/hypermesh/renter/hardware";
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={qc}>
        <AuthTransportProvider>
          <TenantProvider>
            <EdgeAuthSync>
              <HypermeshAppShell>
                <RenterHardwarePage />
              </HypermeshAppShell>
            </EdgeAuthSync>
          </TenantProvider>
        </AuthTransportProvider>
      </QueryClientProvider>
    );
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "agx-large a6400000" })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Your Model$/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /AGX Orin 64GB/i })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "agx-large a6400000" }));
    const submit = screen.getByRole("button", { name: buyerUse ? /Review USD lease/i : /Reserve lease/i });
    if (buyerUse) {
      expect(submit).toBeDisabled();
      await user.selectOptions(screen.getByLabelText("Intended use"), buyerUse);
    }
    await user.click(submit);
    await waitFor(() => {
      expect(posted?.kind).toBe("p1_hardware");
    });
    expect(posted?.class_id).toBe("agx-large");
    expect(posted?.device_id).toBe("a6400000-0640-4000-8000-000000000001");
    expect(posted?.catalog_id).toBeUndefined();
    expect(posted?.buyer_use).toBe(buyerUse);
    expect(posted).not.toHaveProperty("renter_user_id");
    expect(posted?.purpose).toBe("renter");
  });

  it("does not fetch payment details until an owned rental is selected", async () => {
    stubPortalControls(RENTER_SESSION);
    let reads = 0;
    server.use(
      http.get(`${PAY_BASE}/api/v1/payments/billing-records/:id`, () => { reads++; return HttpResponse.json({}, { status: 404 }); }),
      http.get(`${GW_BASE}/api/v1/hypermesh/leases/:id/receipt-provenance`, () => { reads++; return HttpResponse.json({}, { status: 404 }); })
    );
    nav.pathname = "/dashboard/hypermesh/renter/receipts";
    nav.search = new URLSearchParams();
    renderInShell(<RenterReceiptsPage />);
    await screen.findByRole("region", { name: "Payment history" });
    expect(reads).toBe(0);
    cleanup();
    nav.search = new URLSearchParams({ lease: "same-tenant-other-user" });
    renderInShell(<RenterReceiptsPage />);
    await screen.findByText("Payment unavailable.");
    expect(reads).toBe(0);
  });

  it("keeps a failed rental list separate from a successful empty list", async () => {
    stubPortalControls(RENTER_SESSION);
    let failed = true;
    server.use(http.get(`${GW_BASE}/api/v1/hypermesh/leases`, () => failed ? HttpResponse.json({}, { status: 503 }) : HttpResponse.json([])));
    nav.pathname = "/dashboard/hypermesh/renter/leases";
    renderInShell(<RenterLeasesPage />);
    await screen.findByRole("button", { name: "Retry rentals" });
    expect(screen.queryByText(/No leases/)).not.toBeInTheDocument();
    failed = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry rentals" }));
    await screen.findByText(/No leases/);
  });

  it("shows a receipt for a paid lease", async () => {
    stubPortalControls(RENTER_SESSION);
    nav.pathname = "/dashboard/hypermesh/renter/receipts";
    nav.search = new URLSearchParams({ lease: "1ea5e000-0000-4000-8000-000000000001" });
    renderInShell(<RenterReceiptsPage />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Open active lease/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /Open active lease/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/leases/1ea5e000-0000-4000-8000-000000000001"
    );
    expect(
      screen.queryByText(/Payment-service converts that cash to USDC and allocates it to the lease contract/i)
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/payment-service converts/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/cash was converted/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        /The system converted that Stripe cash to USDC and allocated it to the lease contract/i
      )
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/host was paid/i)).not.toBeInTheDocument();
    expect(screen.queryByText("net_usdc_atoms")).not.toBeInTheDocument();
    expect(screen.queryByText("unit_map")).not.toBeInTheDocument();
    expect(screen.queryByText(/host pubkey/i)).not.toBeInTheDocument();
  });

  it("shows original paid tax and bound offer versions after refund", async () => {
    stubPortalControls(RENTER_SESSION);
    const bill = "b1110000-0000-4000-8000-000000000001";
    server.use(
      http.get(`${PAY_BASE}/api/v1/payments/billing-records/${bill}`, () => HttpResponse.json({
        id: bill, status: "refunded", amount: 0, currency: "usd", payment_type: "usdc",
        extra_metadata: { tax_receipt: { tax_version: "EXAMPLE-tax-v1", subtotal_cents: 1200, tax_cents: 120, total_cents: 1320 } },
      })),
      http.get(`${GW_BASE}/api/v1/hypermesh/leases/:lease_id/receipt-provenance`, ({ params }) => HttpResponse.json({
        lease_id: String(params.lease_id), billing_record_id: bill,
        ruleset_version: "lease-fixed-hour/v1", throughput_map_version: "catalog-throughput/v1:original",
      }))
    );
    nav.pathname = "/dashboard/hypermesh/renter/receipts";
    nav.search = new URLSearchParams({ lease: "1ea5e000-0000-4000-8000-000000000001" });
    renderInShell(<RenterReceiptsPage />);
    await waitFor(() => expect(screen.getByText("EXAMPLE-tax-v1")).toBeInTheDocument());
    expect(screen.getByText("lease-fixed-hour/v1")).toBeInTheDocument();
    expect(screen.getByText("catalog-throughput/v1:original")).toBeInTheDocument();
    expect(screen.getByText(/Original paid total/)).toHaveTextContent("13.20");
  });

  it("does not render a number from net_usdc_atoms when usdc_conversion is missing", async () => {
    stubPortalControls(RENTER_SESSION);
    server.use(
      http.get(
        `${PAY_BASE}/api/v1/payments/billing-records/:billing_record_id`,
        ({ params }) =>
          HttpResponse.json({
            id: String(params.billing_record_id),
            status: "succeeded",
            amount: 2500,
            currency: "usd",
            payment_type: "usdc",
            extra_metadata: {},
            created_at: "2020-01-02T00:00:00Z",
            net_usdc_atoms: 12_000_000,
            host_pubkey: "HostUsdcPubkey1111111111111111111111111111",
          })
      )
    );
    nav.pathname = "/dashboard/hypermesh/renter/receipts";
    nav.search = new URLSearchParams({ lease: "1ea5e000-0000-4000-8000-000000000001" });
    renderInShell(<RenterReceiptsPage />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Open active lease/i })).toBeInTheDocument();
    });
    expect(screen.queryByText("12000000")).not.toBeInTheDocument();
    expect(screen.queryByText("net_usdc_atoms")).not.toBeInTheDocument();
    expect(screen.queryByText("unit_map")).not.toBeInTheDocument();
    expect(
      screen.queryByText("HostUsdcPubkey1111111111111111111111111111")
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/host pubkey/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/cash was converted/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/host was paid/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/payment-service converts/i)).not.toBeInTheDocument();
  });

  it("does not render atoms when usdc_conversion is present but not unit_map", async () => {
    stubPortalControls(RENTER_SESSION);
    server.use(
      http.get(
        `${PAY_BASE}/api/v1/payments/billing-records/:billing_record_id`,
        ({ params }) =>
          HttpResponse.json({
            id: String(params.billing_record_id),
            status: "succeeded",
            amount: 2500,
            currency: "usd",
            payment_type: "usdc",
            extra_metadata: {},
            created_at: "2020-01-02T00:00:00Z",
            net_usdc_atoms: 12_000_000,
            usdc_conversion: "other",
            host_pubkey: "HostUsdcPubkey1111111111111111111111111111",
          })
      )
    );
    nav.pathname = "/dashboard/hypermesh/renter/receipts";
    nav.search = new URLSearchParams({ lease: "1ea5e000-0000-4000-8000-000000000001" });
    renderInShell(<RenterReceiptsPage />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Open active lease/i })).toBeInTheDocument();
    });
    expect(screen.queryByText("12000000")).not.toBeInTheDocument();
    expect(screen.queryByText("net_usdc_atoms")).not.toBeInTheDocument();
    expect(screen.queryByText("unit_map")).not.toBeInTheDocument();
    expect(
      screen.queryByText("HostUsdcPubkey1111111111111111111111111111")
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/host pubkey/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/cash was converted/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/host was paid/i)).not.toBeInTheDocument();
  });

  it("keeps host settlement details off renter receipts even with older API responses", async () => {
    stubPortalControls(RENTER_SESSION);
    server.use(
      http.get(
        `${PAY_BASE}/api/v1/payments/billing-records/:billing_record_id`,
        ({ params }) =>
          HttpResponse.json({
            id: String(params.billing_record_id),
            status: "succeeded",
            amount: 2500,
            currency: "usd",
            payment_type: "usdc",
            extra_metadata: {},
            created_at: "2020-01-02T00:00:00Z",
            net_usdc_atoms: 12_000_000,
            usdc_conversion: "unit_map",
            host_pubkey: "HostUsdcPubkey1111111111111111111111111111",
          })
      )
    );
    nav.pathname = "/dashboard/hypermesh/renter/receipts";
    nav.search = new URLSearchParams({ lease: "1ea5e000-0000-4000-8000-000000000001" });
    renderInShell(<RenterReceiptsPage />);
    expect((await screen.findAllByRole("heading", { name: "Receipt" })).length).toBeGreaterThan(0);
    expect(screen.queryByText("12000000")).not.toBeInTheDocument();
    expect(screen.queryByText("HostUsdcPubkey1111111111111111111111111")).not.toBeInTheDocument();
    expect(screen.queryByText(/cash was converted/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/host was paid/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/payment-service converts/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/allocated/i)).not.toBeInTheDocument();
  });

  it("mints renter|service keys only on the renter keys page", async () => {
    nav.pathname = "/dashboard/hypermesh/renter/keys";
    renderInShell(<RenterKeysPage />);
    await waitFor(() => {
      expect(screen.getByLabelText(/^Purpose$/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("option", { name: /^renter$/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /^service$/i })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^ir$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Last used/i })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Current mapped lease/i })).toBeInTheDocument();
    expect(screen.getByText("llama-3.1-8b-q4 · 1ea5e000-0000-4000-8000-000000000001")).toBeInTheDocument();
    expect(screen.getByText("2020-06-01 00:00")).toBeInTheDocument();
  });

  it("renders renter home strips without take or classify copy", async () => {
    nav.pathname = "/dashboard/hypermesh/renter";
    renderInShell(<RenterHome />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Renter$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /^Catalog$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Active leases$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Spend$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Keys$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Recent errors$/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText("Certified").length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText("Candidate").length).toBeGreaterThan(0);
    expect(screen.queryByText(/12%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/classify/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/WG keys/i)).not.toBeInTheDocument();
  });

  it("adds a catalog CTA when lease tables are empty", async () => {
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/leases`, () => HttpResponse.json([]))
    );
    nav.pathname = "/dashboard/hypermesh/renter";
    renderInShell(<RenterHome />);
    await waitFor(() => {
      expect(
        screen.getByText((_, node) =>
          node?.tagName === "P" &&
          node.textContent === "No active leases. Start from the catalog."
        )
      ).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Start from the catalog." })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/catalog"
    );
    cleanup();
    nav.pathname = "/dashboard/hypermesh/renter/leases";
    renderInShell(<RenterLeasesPage />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Start from the catalog\./i })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /Start from the catalog\./i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/renter/catalog"
    );
  });

  it("opens a renter lease detail from the existing leases API", async () => {
    nav.pathname = "/dashboard/hypermesh/renter/leases/1ea5e000-0000-4000-8000-000000000001";
    renderInShell(
      <RenterLeaseDetailPage leaseId="1ea5e000-0000-4000-8000-000000000001" />
    );
    await waitFor(() => {
      expect(screen.getByText(/Customer price/i)).toBeInTheDocument();
    });
    expect(screen.getByText("$12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copy billing record id/i })).toBeInTheDocument();
    expect(screen.getByText("12.00 USDC")).toBeInTheDocument();
    expect(screen.getByText(/Reserve lease hours from the selected organization quota/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /AIuditor lease audit/i })).toBeInTheDocument();
    });
    expect(screen.getByText("offered")).toBeInTheDocument();
    expect(screen.getByText("paid")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Export audit/i })).toBeInTheDocument();
    // Paid lease: no Renew, and the page says how to get more hours.
    expect(screen.queryByRole("button", { name: /^Renew$/i })).not.toBeInTheDocument();
    expect(screen.getByText(/To add hours, open a new lease/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Complete$/i })).toBeInTheDocument();
    cleanup();
    const user = userEvent.setup();
    let renewed: Record<string, unknown> | undefined;
    let completed = false;
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/leases/:lease_id`, ({ params }) =>
        HttpResponse.json({
          id: String(params.lease_id),
          kind: "p2_loaded_model",
          status: "active",
          catalog_id: "llama-3.1-8b-q4",
          class_id: "agx-large",
          gross_cents: null,
          usage: { token_count: 0, loaded_hours: 0 },
          created_at: "2020-01-02T00:00:00Z",
          purpose: "renter",
          billing_record_id: null,
        })
      ),
      http.post(`${GW_BASE}/api/v1/hypermesh/leases/:lease_id/renew`, async ({ request }) => {
        renewed = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          id: "1ea5e000-0000-4000-8000-000000000001",
          kind: "p2_loaded_model",
          status: "active",
          catalog_id: "llama-3.1-8b-q4",
          class_id: "agx-large",
          gross_cents: 1200,
          usage: { token_count: 0, loaded_hours: 0 },
          created_at: "2020-01-02T00:00:00Z",
        });
      }),
      http.post(`${GW_BASE}/api/v1/hypermesh/leases/:lease_id/complete`, () => {
        completed = true;
        return HttpResponse.json({
          id: "1ea5e000-0000-4000-8000-000000000001",
          kind: "p2_loaded_model",
          status: "ended",
          catalog_id: "llama-3.1-8b-q4",
          class_id: "agx-large",
          gross_cents: 1200,
          usage: { token_count: 0, loaded_hours: 0 },
          created_at: "2020-01-02T00:00:00Z",
        });
      })
    );
    nav.pathname = "/dashboard/hypermesh/renter/leases/1ea5e000-0000-4000-8000-000000000001";
    renderInShell(
      <RenterLeaseDetailPage leaseId="1ea5e000-0000-4000-8000-000000000001" />
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Renew$/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /^Renew$/i }));
    await waitFor(() => {
      expect(renewed).toEqual({ reserved_hours: 1 });
    });
    await user.click(screen.getByRole("button", { name: /^Complete$/i }));
    await waitFor(() => {
      expect(completed).toBe(true);
    });
    expect(screen.queryByText(/payment-service converts/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/allocated/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/cash was converted/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/host was paid/i)).not.toBeInTheDocument();
    expect(screen.queryByText("net_usdc_atoms")).not.toBeInTheDocument();
    expect(screen.queryByText("unit_map")).not.toBeInTheDocument();
  });

  it("shows host certification states, a link to earnings, and no bank CTA", async () => {
    stubPortalControls(HOST_SESSION);
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Host$/i })).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText("Green")).toBeInTheDocument();
    });
    expect(screen.getByText("Never run")).toBeInTheDocument();
    expect(screen.getByText("enrolled")).toBeInTheDocument();
    expect(screen.getByText("online")).toBeInTheDocument();
    expect(screen.getAllByText("sell_pause").length).toBeGreaterThan(0);
    expect(screen.queryByText("n/a")).not.toBeInTheDocument();
    expect(screen.queryByText("draining")).not.toBeInTheDocument();
    expect(screen.queryByText("off")).not.toBeInTheDocument();
    expect(screen.queryByText(/soak/i)).not.toBeInTheDocument();
    expect(within(screen.getByRole("navigation", {name: "Host actions"})).getByRole("link", {name: "Earnings"})).toHaveAttribute("href", "/dashboard/hypermesh/host/earnings");
    expect(screen.queryByText(/Connect/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/bank/i)).not.toBeInTheDocument();
    expect(screen.getByText(/owner console on the box/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pause selling/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Host certification$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View benchmark results/i })).toHaveAttribute(
      "href",
      "/dashboard/hypermesh/performance"
    );
    expect(screen.queryByText(/Path B/)).not.toBeInTheDocument();
  });

  it("posts sell_pause on the existing jobs channel", async () => {
    const user = userEvent.setup();
    let posted: Record<string, unknown> | undefined;
    stubPortalControls(HOST_SESSION);
    server.use(
      http.post(`${GW_BASE}/api/v1/hypermesh/jobs`, async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          { id: "b0b00000-0000-4000-8000-000000000001", kind: "sell_pause" },
          { status: 201 }
        );
      })
    );
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Pause selling/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Pause selling/i }));
    await waitFor(() => {
      expect(posted?.kind).toBe("sell_pause");
    });
    expect(posted?.device_id).toBe("a6400000-0640-4000-8000-000000000001");
  });

  it("posts a resume on the sell_pause channel when the host is paused", async () => {
    const user = userEvent.setup();
    let posted: Record<string, unknown> | undefined;
    stubPortalControls(HOST_SESSION);
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/host-org/devices`, () =>
        HttpResponse.json([
          {
            id: "a6400000-0640-4000-8000-000000000001",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            class_id: "agx-large",
            host_org_id: "f1be0000-1ab5-4000-8000-000000000001",
            serial: "FYBER-AGX-01",
            path_b_state: "green",
            sell_state: "paused",
            enrolled: true,
            last_heartbeat_at: "2020-01-02T00:00:00Z",
            last_path_b_at: "2020-01-02T00:00:00Z",
            tunnel_status: "allocated",
            tunnel_peer_set: true,
            tunnel_ack_applied: false,
          },
        ])
      ),
      http.post(`${GW_BASE}/api/v1/hypermesh/jobs`, async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          { id: "b0b00000-0000-4000-8000-000000000002", kind: "sell_pause" },
          { status: 201 }
        );
      })
    );
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Resume selling/i })).toBeEnabled();
    });
    expect(screen.queryByRole("button", { name: /Pause selling/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Resume selling/i }));
    await waitFor(() => {
      expect(posted?.resume).toBe(true);
    });
    expect(posted?.kind).toBe("sell_pause");
    expect(posted?.device_id).toBe("a6400000-0640-4000-8000-000000000001");
    expect(posted?.until).toBeUndefined();
  });

  it("loads and updates only the selected host privacy choice", async () => {
    const user = userEvent.setup();
    stubPortalControls(HOST_SESSION);
    const path = `${GW_BASE}/api/v1/hypermesh/devices/a6400000-0640-4000-8000-000000000001/private`;
    server.use(
      http.get(path, () => HttpResponse.json({ private: true })),
      http.put(`${path}/false`, () => HttpResponse.json({ private: false })),
      http.put(`${path}/true`, () => HttpResponse.json({ private: true })),
    );
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    const first = await screen.findByRole("switch", { name: /FYBER-AGX-01/ });
    expect(first).toBeChecked();
    await user.click(first);
    await waitFor(() => expect(first).not.toBeChecked());
    await user.click(first);
    await waitFor(() => expect(first).toBeChecked());
    expect(screen.getByRole("switch", { name: /FYBER-AGX-02/ })).not.toBeChecked();
  });

  it("pauses the caller's own host when another org's host is listed first", async () => {
    const user = userEvent.setup();
    let posted: Record<string, unknown> | undefined;
    const orgA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const orgB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    stubPortalControls(HOST_SESSION);
    const host = (id: string, org: string, serial: string, sell_state: string) => ({
      id,
      tenant_id: "00000000-0000-0000-0000-000000000001",
      class_id: "agx-large",
      host_org_id: org,
      serial,
      path_b_state: "green",
      sell_state,
      enrolled: true,
      last_heartbeat_at: null,
      last_path_b_at: null,
    });
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/host-org`, () =>
        HttpResponse.json({ host_org_id: orgB, fleet_wide: false })
      ),
      http.get(`${GW_BASE}/api/v1/hypermesh/host-org/devices`, () =>
        HttpResponse.json([
          host("a6400000-0640-4000-8000-00000000000a", orgA, "ORG-A-BOX", "paused"),
          host("a6400000-0640-4000-8000-00000000000b", orgB, "ORG-B-BOX", "n/a"),
        ])
      ),
      http.post(`${GW_BASE}/api/v1/hypermesh/jobs`, async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          { id: "b0b00000-0000-4000-8000-000000000003", kind: "sell_pause" },
          { status: 201 }
        );
      })
    );
    nav.pathname = "/dashboard/hypermesh/host";
    renderInShell(<HostHome />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Pause selling/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Resume selling/i })).not.toBeInTheDocument();
    expect(await screen.findByRole("switch", { name: /ORG-B-BOX/ })).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /ORG-A-BOX/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Pause selling/i }));
    await waitFor(() => {
      expect(posted?.device_id).toBe("a6400000-0640-4000-8000-00000000000b");
    });
  });

  it("maps node Sell labels instead of raw sell_state", async () => {
    stubPortalControls(HOST_SESSION);
    nav.pathname = "/dashboard/hypermesh/host/node";
    renderInShell(<HostNodePage />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Node$/i })).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getAllByText(/Sell: sell_pause/).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/Sell: n\/a/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sell: draining/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sell: off/)).not.toBeInTheDocument();
    expect(screen.getByText("Tunnel: waiting on the box")).toBeInTheDocument();
    expect(screen.queryByText("Tunnel: not allocated")).not.toBeInTheDocument();
    expect(screen.queryByText(/peer_public_key/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/server_public_key/i)).not.toBeInTheDocument();
  });

  it("keeps an enrolled node paused before its first heartbeat", async () => {
    const user = userEvent.setup();
    const deviceId = "a6400000-0640-4000-8000-000000000002";
    const node = {
      tenant_id: "00000000-0000-0000-0000-000000000001",
      class_id: "agx-large",
      host_org_id: "f1be0000-1ab5-4000-8000-000000000001",
      path_b_state: "uncertified",
      sell_state: "paused",
      enrolled: true,
      last_heartbeat_at: null,
      last_path_b_at: null,
    };
    let posted: unknown;
    stubPortalControls(HOST_SESSION);
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/host-org/devices`, () =>
        HttpResponse.json([
          { ...node, id: "a6400000-0640-4000-8000-000000000001", serial: "AGX-01", last_heartbeat_at: "2020-01-02T00:00:00Z" },
          { ...node, id: deviceId, serial: "AGX-02" },
        ])
      ),
      http.post(`${GW_BASE}/api/v1/hypermesh/jobs`, async ({ request }) => {
        posted = await request.json();
        return HttpResponse.json({ id: "b0b00000-0000-4000-8000-000000000002", kind: "sell_pause" }, { status: 201 });
      })
    );
    nav.pathname = "/dashboard/hypermesh/host/node";
    renderInShell(<HostNodePage />);
    const picker = await screen.findByRole("combobox", { name: "Host device" });
    expect(screen.queryByRole("button", { name: "Keep selling paused" })).not.toBeInTheDocument();
    await user.selectOptions(picker, deviceId);
    await user.click(await screen.findByRole("button", { name: "Keep selling paused" }));
    await waitFor(() => expect(posted).toEqual({ device_id: deviceId, kind: "sell_pause" }));
  });

  it("mints an enroll token without exposing WireGuard keys", async () => {
    const user = userEvent.setup();
    stubPortalControls(HOST_SESSION);
    nav.pathname = "/dashboard/hypermesh/host/enroll";
    renderInShell(<HostEnrollPage />);
    const tokenSetup = screen.getByText("Set up a host with a token");
    expect(tokenSetup.closest("details")).not.toHaveAttribute("open");
    await user.click(tokenSetup);
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: /Mint enroll token/i }).length).toBeGreaterThan(0);
    });
    expect(screen.getByRole("heading", { name: /^Tenant id$/i })).toBeInTheDocument();
    expect(screen.getByText("00000000-0000-0000-0000-000000000001")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Tenant id" })).getByText(/HYPERMESH_TENANT_ID/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Install Hypermesh on your host" })).toHaveTextContent("Check the host name");
    await user.click(screen.getAllByRole("button", { name: /Mint enroll token/i })[0]);
    await waitFor(() => {
      expect(screen.getAllByText(/enroll-once-token/).length).toBeGreaterThan(0);
    });
    expect(screen.getByText(/HYPERMESH_ENROLL_TOKEN=enroll-once-token/)).toBeInTheDocument();
    expect(screen.queryByText(/peer_private_key/i)).not.toBeInTheDocument();
    expect(screen.getByText("agent.env")).toBeInTheDocument();
  });

  it("retires an enrolled box", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    let retired = "";
    stubPortalControls(HOST_SESSION);
    server.use(
      http.post(
        `${GW_BASE}/api/v1/hypermesh/devices/:device_id/deenroll`,
        ({ params }) => {
          retired = String(params.device_id);
          return HttpResponse.json({ id: retired, enrolled: false });
        }
      )
    );
    nav.pathname = "/dashboard/hypermesh/host/enroll";
    renderInShell(<HostEnrollPage />);
    const tokenSetup = screen.getByText("Set up a host with a token");
    expect(tokenSetup.closest("details")).not.toHaveAttribute("open");
    await user.click(tokenSetup);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Retire box/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Retire box/i }));
    await waitFor(() => {
      expect(retired).toBe("a6400000-0640-4000-8000-000000000001");
    });
  });

  it("offers experimental Apple enrollment without exposing other private classes", async () => {
    const user = userEvent.setup();
    stubPortalControls(HOST_SESSION);
    server.use(http.get(`${GW_BASE}/api/v1/hypermesh/host-org/classes`, () => HttpResponse.json([
      { id: "darwin-arm64-lab", vendor: "Apple", sku: "Experimental Apple silicon (enrollment only)",
        module: "Apple silicon", public_sku: false, hourly_rate_cents: 0 },
      { id: "thor", vendor: "Seeed", sku: "Private Thor", public_sku: false, hourly_rate_cents: 0 },
    ])));
    nav.pathname = "/dashboard/hypermesh/host/enroll";
    renderInShell(<HostEnrollPage />);
    const tokenSetup = screen.getByText("Set up a host with a token");
    expect(tokenSetup.closest("details")).not.toHaveAttribute("open");
    await user.click(tokenSetup);
    const option = await screen.findByRole("option", { name: /Experimental Apple silicon/ });
    expect(option).toHaveValue("darwin-arm64-lab");
    expect(screen.queryByRole("option", { name: /Private Thor/ })).not.toBeInTheDocument();
    expect(screen.getByText(/This class has no fixed RAM capacity/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Host name$/i), "macmini-lab");
    await user.click(screen.getByRole("button", { name: /Register box/i }));
    await screen.findByText(/HYPERMESH_ENROLL_TOKEN=/);
  });

  it("registers a first box and shows the issued enroll token", async () => {
    const user = userEvent.setup();
    let created: Record<string, unknown> | undefined;
    stubPortalControls(HOST_SESSION);
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/devices`, ({ request }) => {
        const view = new URL(request.url).searchParams.get("view");
        if (view === "portal") return HttpResponse.json([]);
        return HttpResponse.json([]);
      }),
      http.post(`${GW_BASE}/api/v1/hypermesh/devices`, async ({ request }) => {
        created = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: "a6400000-0640-4000-8000-000000000099",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            class_id: "agx-large",
            host_org_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0008",
            serial: "AGX-NEW-01",
            path_b_state: "never-run",
            sell_state: "n/a",
            enrolled: false,
            last_heartbeat_at: null,
            last_path_b_at: null,
            issued_enroll_token: "enroll-once-token",
          },
          { status: 201 }
        );
      })
    );
    nav.pathname = "/dashboard/hypermesh/host/enroll";
    renderInShell(<HostEnrollPage />);
    const tokenSetup = screen.getByText("Set up a host with a token");
    expect(tokenSetup.closest("details")).not.toHaveAttribute("open");
    await user.click(tokenSetup);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Register box/i })).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText("No hosts registered.")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByRole("option", { name: /AGX Orin 64GB/i })).toBeInTheDocument();
    });
    await user.type(screen.getByLabelText(/^Host name$/i), "AGX-NEW-01");
    await user.click(screen.getByRole("button", { name: /Register box/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/enroll-once-token/).length).toBeGreaterThan(0);
    });
    expect(created).toEqual({
      class_id: "agx-large",
      serial: "AGX-NEW-01",
      path_a: {
        sku: "AGX Orin 64GB",
        vendor: "NVIDIA",
        module: "AGX Orin 64GB",
        intake_result: "accepted",
        identity: "AGX-NEW-01",
      },
      role: "host",
    });
    expect(screen.getByText(/HYPERMESH_ENROLL_TOKEN=enroll-once-token/)).toBeInTheDocument();
  });

  it("registers as the caller's org when another org's hosts are listed first", async () => {
    const user = userEvent.setup();
    let created: Record<string, unknown> | undefined;
    const orgA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const orgB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    stubPortalControls(HOST_SESSION);
    window.sessionStorage.setItem(HOST_ORG_STORAGE_KEY, orgA);
    const host = (id: string, org: string, serial: string) => ({
      id,
      tenant_id: "00000000-0000-0000-0000-000000000001",
      class_id: "agx-large",
      host_org_id: org,
      serial,
      path_b_state: "green",
      sell_state: "n/a",
      enrolled: true,
      last_heartbeat_at: null,
      last_path_b_at: null,
    });
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/host-org`, () =>
        HttpResponse.json({ host_org_id: orgB, fleet_wide: false })
      ),
      http.get(`${GW_BASE}/api/v1/hypermesh/devices`, () =>
        HttpResponse.json([
          host("a6400000-0640-4000-8000-00000000000a", orgA, "ORG-A-BOX"),
          host("a6400000-0640-4000-8000-00000000000b", orgB, "ORG-B-BOX"),
        ])
      ),
      http.post(`${GW_BASE}/api/v1/hypermesh/devices`, async ({ request }) => {
        created = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            ...host("a6400000-0640-4000-8000-000000000099", orgB, "ORG-B-NEW"),
            enrolled: false,
            issued_enroll_token: "enroll-once-token",
          },
          { status: 201 }
        );
      })
    );
    nav.pathname = "/dashboard/hypermesh/host/enroll";
    renderInShell(<HostEnrollPage />);
    const tokenSetup = screen.getByText("Set up a host with a token");
    expect(tokenSetup.closest("details")).not.toHaveAttribute("open");
    await user.click(tokenSetup);
    await waitFor(() => {
      expect(screen.getByText("ORG-B-BOX")).toBeInTheDocument();
    });
    // Only the caller's own host gets token and Retire buttons.
    expect(screen.getAllByRole("button", { name: /Retire box/i })).toHaveLength(1);
    const rowA = screen.getByText("ORG-A-BOX").closest("tr") as HTMLElement;
    expect(within(rowA).queryByRole("button")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("option", { name: /AGX Orin 64GB/i })).toBeInTheDocument();
    });
    await user.type(screen.getByLabelText(/^Host name$/i), "ORG-B-NEW");
    await user.click(screen.getByRole("button", { name: /Register box/i }));
    await waitFor(() => {
      expect(created).toBeDefined();
    });
    expect(created?.host_org_id).toBeUndefined();
    expect(created?.serial).toBe("ORG-B-NEW");
  });

  it("retries a failed host payout read without fetching renter history", async () => {
    stubPortalControls(HOST_SESSION);
    let failed = true;
    let rentalReads = 0;
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/payouts`, () => failed ? HttpResponse.json({}, { status: 503 }) : HttpResponse.json([])),
      http.get(`${GW_BASE}/api/v1/hypermesh/leases`, () => { rentalReads++; return HttpResponse.json([]); })
    );
    nav.pathname = "/dashboard/hypermesh/host/earnings";
    renderInShell(<HostEarningsPage />);
    await screen.findByRole("button", { name: "Retry earnings" });
    expect(screen.queryByText(/Pending net/)).not.toBeInTheDocument();
    failed = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry earnings" }));
    await screen.findByText("No earnings yet.");
    expect(rentalReads).toBe(0);
  });

  it("lists owed payouts and does not mark them sent", async () => {
    stubPortalControls(HOST_SESSION);
    nav.pathname = "/dashboard/hypermesh/host/earnings";
    renderInShell(<HostEarningsPage />);
    await waitFor(() => {
      expect(screen.getByText(/Pending payouts are owed, not sent/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Status: pending")).toBeInTheDocument();
    expect(screen.getByText("1ea5e000-0000-4000-8000-000000000001")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Connect/i })).not.toBeInTheDocument();
  });

  it("shows earnings as unavailable when the payouts endpoint is missing", async () => {
    stubPortalControls(HOST_SESSION);
    server.use(
      http.get(`${GW_BASE}/api/v1/hypermesh/payouts`, () => new HttpResponse(null, { status: 404 }))
    );
    nav.pathname = "/dashboard/hypermesh/host/earnings";
    renderInShell(<HostEarningsPage />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Retry earnings" })).toBeInTheDocument();
    });
    expect(screen.queryByText(/Pending net/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Connect/i })).not.toBeInTheDocument();
  });

  it("returns from keys to the selected rental without adding credentials to navigation", async () => {
    stubPortalControls(RENTER_SESSION);
    nav.pathname = "/dashboard/hypermesh/renter/keys";
    nav.search = new URLSearchParams({ lease: "selected-rental" });
    renderInShell(<RenterKeysPage />);
    expect(await screen.findByRole("link", { name: "Return to rental instructions" })).toHaveAttribute("href", "/dashboard/hypermesh/renter/access?lease=selected-rental");
  });

  it("shows a renter how to call the router without sending a prompt", async () => {
    stubPortalControls(RENTER_SESSION);
    nav.pathname = "/dashboard/hypermesh/renter/access";
    renderInShell(<RenterAccessPage />);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Call your lease/i })).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(document.body.textContent).toContain(
        "1ea5e000-0000-4000-8000-000000000001"
      );
    });
    expect(screen.getByRole("heading", { name: /^UI$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^CLI$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /SDK \/ LLM/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Editor$/i })).toBeInTheDocument();
    const samples = Array.from(document.querySelectorAll("pre"))
      .map((node) => node.textContent ?? "")
      .join("\n");
    expect(samples).toContain("llama-3.1-8b-q4");
    expect(samples).toContain("https://chat.test.hyperme.sh/v1");
    expect(samples).toContain("Bearer");
    expect(samples).not.toContain("lease_id");
    expect(samples).not.toContain("X-Tenant-ID");
    expect(screen.getAllByText(/chat\.test\.hyperme\.sh/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /send/i })).not.toBeInTheDocument();
  });

  it("does not show another host when an activity deep link is outside the scoped inventory", async () => {
    stubPortalControls(HOST_SESSION);
    nav.pathname = "/dashboard/hypermesh/host/audit";
    nav.search.set("device", "unavailable-device");
    renderInShell(<HostAuditPage />);
    expect(await screen.findByText("Host not found.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", {name: "FYBER-AGX-01"})).not.toBeInTheDocument();
  });

  it("shows host work without reading the dual-role customer’s renter leases or tenant inventory", async () => {
    stubPortalControls({ ...HOST_SESSION, groups: ["host", "renter"], can_see_leases: true });
    const forbidden = vi.fn(() => HttpResponse.json([]));
    server.use(http.get(`${GW_BASE}/api/v1/hypermesh/leases`, forbidden),
      http.get(`${GW_BASE}/api/v1/hypermesh/devices`, forbidden));
    nav.pathname = "/dashboard/hypermesh/host/audit";
    renderInShell(<HostAuditPage />);
    expect(await screen.findByText("1 running · 0 awaiting start")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /open audit/i })).not.toBeInTheDocument();
    expect(forbidden).not.toHaveBeenCalled();
  });
});
