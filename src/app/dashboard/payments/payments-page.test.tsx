import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/test/setup";
import userEvent from "@testing-library/user-event";

import { PaymentsPage } from "@/app/dashboard/payments/payments-page";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";

const nav = vi.hoisted(() => ({ id: "" }));
const PAY_BASE = process.env.NEXT_PUBLIC_PAYMENT_SERVICE_URL ?? "http://127.0.0.1:8003";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.id ? { payment: nav.id } : {}),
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
          <PaymentsPage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("PaymentsPage", () => {
  afterEach(() => {
    cleanup();
    nav.id = "";
  });

  it("shows customer payment history without development forms", async () => {
    renderPage();
    expect(await screen.findByRole("region", { name: "Your payments" })).toBeInTheDocument();
    expect(screen.getAllByText("Status: succeeded").length).toBeGreaterThan(0);
    expect(screen.getByText("Status: pending")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Record usage|Create crypto budget/ })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Budget UUID")).not.toBeInTheDocument();
    expect(screen.queryByText("cs_test_paid_1")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Payment dddddddd-dddd-dddd-dddd-dddddddd0001" })).toHaveAttribute("href", "/dashboard/payments?payment=dddddddd-dddd-dddd-dddd-dddddddd0001");
  });

  it("retries a failed list and pages using the owner API", async () => {
    let failed = true;
    const offsets: string[] = [];
    server.use(http.get(`${PAY_BASE}/api/v1/payments/billing-records`, ({ request }) => {
      const offset = new URL(request.url).searchParams.get("offset") ?? "0";
      offsets.push(offset);
      return failed ? HttpResponse.json({}, { status: 503 }) : HttpResponse.json({ items: [], total: 21, limit: 20, offset: Number(offset) });
    }));
    renderPage();
    await screen.findByRole("button", { name: "Retry payments" });
    expect(screen.queryByText(/No payments/)).not.toBeInTheDocument();
    failed = false;
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Retry payments" }));
    await screen.findByText("No payments on this page.");
    await user.click(screen.getByRole("button", { name: "Next page" }));
    await screen.findByText("Page 2");
    expect(offsets).toContain("20");
  });

  it.each([403, 404])("uses the same unavailable detail for denied/missing payment (%s)", async status => {
    nav.id = "same-tenant-other-user";
    server.use(http.get(`${PAY_BASE}/api/v1/payments/billing-records/:id`, () => HttpResponse.json({ detail: "Private purchase" }, { status })));
    renderPage();
    await screen.findByText("Payment unavailable.");
    expect(screen.queryByText("Private purchase")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Complete purchase" })).not.toBeInTheDocument();
  });

  it("keeps incomplete checkout separate from a paid purchase", async () => {
    nav.id = "owned-payment";
    let completed = false;
    const row = { id: nav.id, status: "pending", amount: 2500, currency: "usd", payment_type: "usdc", extra_metadata: { listing_id: "owned-listing" } };
    server.use(
      http.get(`${PAY_BASE}/api/v1/payments/billing-records/:id`, () => HttpResponse.json(row)),
      http.post(`${process.env.NEXT_PUBLIC_MARKETPLACE_SERVICE_URL ?? "http://127.0.0.1:8005"}/api/v1/marketplace/listings/:id/purchase`, async ({ request, params }) => {
        expect(params.id).toBe("owned-listing");
        expect(await request.json()).toEqual({ billing_record_id: "owned-payment" });
        completed = true;
        return HttpResponse.json({ license_key: "owned-license" });
      })
    );
    renderPage();
    await screen.findByText(/Payment is incomplete/);
    expect(screen.queryByRole("button", { name: "Complete purchase" })).not.toBeInTheDocument();
    expect(completed).toBe(false);
    cleanup(); row.status = "succeeded";
    renderPage();
    await userEvent.setup().click(await screen.findByRole("button", { name: "Complete purchase" }));
    await screen.findByText("Purchase complete.");
    expect(completed).toBe(true);
    expect(screen.getByText("License key: owned-license")).toBeInTheDocument();
  });
});
