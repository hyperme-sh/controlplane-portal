import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MarketplacePage } from "@/app/dashboard/marketplace/marketplace-page";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const MKT_BASE =
  process.env.NEXT_PUBLIC_MARKETPLACE_SERVICE_URL ?? "http://127.0.0.1:8005";
const PAY_BASE =
  process.env.NEXT_PUBLIC_PAYMENT_SERVICE_URL ?? "http://127.0.0.1:8003";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "tok" },
    status: "authenticated",
  }),
}));

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <MarketplacePage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("MarketplacePage", () => {
  // The type filter leaves a modal Select mounted. Vitest has no global
  // afterEach, so Testing Library will not unmount it on its own, and the
  // open list intercepts the later Pay in USDC click.
  afterEach(() => {
    cleanup();
  });

  it("loads listings from marketplace-service (MSW)", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Test plugin")).toBeInTheDocument();
    });
    expect(screen.getByText("Agent bot")).toBeInTheDocument();
  });

  it("type filter requests listings with listing_type query param", async () => {
    let lastListingsUrl = "";
    server.use(
      http.get(`${MKT_BASE}/api/v1/marketplace/listings`, ({ request }) => {
        lastListingsUrl = request.url;
        const u = new URL(request.url);
        const mine = u.searchParams.get("mine") === "true";
        const lt = u.searchParams.get("listing_type");
        const allItems = [
          {
            id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            seller_id: "11111111-1111-1111-1111-111111111111",
            title: "Test plugin",
            description: "",
            listing_type: "plugin",
            price_type: "free",
            price_amount: null,
            metadata: {},
            is_public: true,
          },
          {
            id: "99999999-9999-9999-9999-999999999999",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            seller_id: "11111111-1111-1111-1111-111111111111",
            title: "Agent bot",
            description: "",
            listing_type: "agent",
            price_type: "free",
            price_amount: null,
            metadata: {},
            is_public: true,
          },
        ];
        const filtered = lt
          ? allItems.filter((i) => i.listing_type === lt)
          : allItems;
        return HttpResponse.json({
          items: mine ? [] : filtered,
          total: mine ? 0 : filtered.length,
          limit: 50,
          offset: 0,
        });
      })
    );

    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByText("Agent bot")).toBeInTheDocument());
    await user.click(document.getElementById("mkt-type")!);
    const agentOption = await screen.findByRole("option", { name: "Agent" });
    await user.click(agentOption);
    await waitFor(() => {
      const u = new URL(lastListingsUrl);
      expect(u.searchParams.get("listing_type")).toBe("agent");
    });
  });

  it("purchase shows license key", async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() =>
      expect(screen.getAllByText("Test plugin").length).toBeGreaterThan(0)
    );
    await user.click(screen.getAllByRole("button", { name: /^Purchase$/i })[0]!);
    await waitFor(() => {
      expect(screen.getByText("test-license-key")).toBeInTheDocument();
    });
  });

  it("subscription and usage listings complete with a billing record id, not card checkout", async () => {
    server.use(
      http.get(`${MKT_BASE}/api/v1/marketplace/listings`, () =>
        HttpResponse.json({
          items: [
            {
              id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1",
              tenant_id: "00000000-0000-0000-0000-000000000001",
              seller_id: "11111111-1111-1111-1111-111111111111",
              title: "Monthly plugin",
              description: "",
              listing_type: "plugin",
              price_type: "subscription",
              price_amount: 500,
              metadata: { stripe_price_id: "price_sub_1" },
              is_public: true,
            },
            {
              id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2",
              tenant_id: "00000000-0000-0000-0000-000000000001",
              seller_id: "11111111-1111-1111-1111-111111111111",
              title: "Usage pack",
              description: "",
              listing_type: "plugin",
              price_type: "usage",
              price_amount: 100,
              metadata: { stripe_price_id: "price_usage_1" },
              is_public: true,
            },
          ],
          total: 2,
          limit: 50,
          offset: 0,
        })
      )
    );

    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Monthly plugin")).toBeInTheDocument();
    });
    expect(screen.getByText("Usage pack")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Pay \(Stripe\)/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "View payments" })
    ).toHaveLength(2);
    // USDC is one payment, not a subscription: only the usage listing offers it.
    expect(screen.getAllByRole("button", { name: /Pay in USDC/i })).toHaveLength(1);
    expect(screen.queryByText("N/A")).not.toBeInTheDocument();
    expect(screen.getByText(/New subscriptions are unavailable/i)).toBeInTheDocument();
  });

  it("Pay in USDC opens a payment bound to the listing, settles test credit and completes", async () => {
    const listingId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3";
    const billingId = "dddddddd-dddd-dddd-dddd-dddddddd0009";
    let opened: unknown = null;
    let purchased: unknown = null;
    server.use(
      http.get(`${MKT_BASE}/api/v1/marketplace/listings`, () =>
        HttpResponse.json({
          items: [
            {
              id: listingId,
              tenant_id: "00000000-0000-0000-0000-000000000001",
              seller_id: "11111111-1111-1111-1111-111111111111",
              title: "Paid plugin",
              description: "",
              listing_type: "plugin",
              price_type: "one_time",
              price_amount: 700,
              metadata: {},
              is_public: true,
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        })
      ),
      http.post(`${PAY_BASE}/api/v1/payments/usdc/lease-payments`, async ({ request }) => {
        opened = await request.json();
        return HttpResponse.json(
          {
            billing_record_id: billingId,
            status: "pending",
            amount_cents: 700,
            amount_atoms: 7000000,
            chain_id: 84532,
            test_credit_available: true,
          },
          { status: 201 }
        );
      }),
      http.post(
        `${MKT_BASE}/api/v1/marketplace/listings/${listingId}/purchase`,
        async ({ request }) => {
          purchased = await request.json();
          return HttpResponse.json({ license_key: "usdc-license-key" });
        }
      )
    );

    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Paid plugin")).toBeInTheDocument();
    });
    const paidRow = screen.getByText("Paid plugin").closest("tr") as HTMLElement;
    await userEvent.click(within(paidRow).getByRole("button", { name: /Pay in USDC/i }));
    await waitFor(() => {
      expect(screen.getByText("usdc-license-key")).toBeInTheDocument();
    });
    expect(opened).toEqual({ amount_cents: 700, listing_id: listingId });
    expect(purchased).toMatchObject({ billing_record_id: billingId });
  });

  it("Pay in USDC without test credit leaves the billing id for a later complete", async () => {
    const listingId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4";
    const billingId = "dddddddd-dddd-dddd-dddd-dddddddd0010";
    server.use(
      http.get(`${MKT_BASE}/api/v1/marketplace/listings`, () =>
        HttpResponse.json({
          items: [
            {
              id: listingId,
              tenant_id: "00000000-0000-0000-0000-000000000001",
              seller_id: "11111111-1111-1111-1111-111111111111",
              title: "Mainnet plugin",
              description: "",
              listing_type: "plugin",
              price_type: "one_time",
              price_amount: 300,
              metadata: {},
              is_public: true,
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        })
      ),
      http.post(`${PAY_BASE}/api/v1/payments/usdc/lease-payments`, () =>
        HttpResponse.json(
          {
            billing_record_id: billingId,
            status: "pending",
            amount_cents: 300,
            amount_atoms: 3000000,
            chain_id: 8453,
            test_credit_available: false,
          },
          { status: 201 }
        )
      )
    );

    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Mainnet plugin")).toBeInTheDocument();
    });
    const mainnetRow = screen.getByText("Mainnet plugin").closest("tr") as HTMLElement;
    await userEvent.click(within(mainnetRow).getByRole("button", { name: /Pay in USDC/i }));
    await waitFor(() => {
      expect(screen.getByText(/Payment is incomplete/)).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Open payment status" })).toHaveAttribute("href", `/dashboard/payments?payment=${billingId}`);
  });
});
