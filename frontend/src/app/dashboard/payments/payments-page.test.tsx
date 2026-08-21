import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PaymentsPage } from "@/app/dashboard/payments/payments-page";
import { rememberPendingCheckoutBillingId } from "@/hooks/use-payments";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const PAY_BASE =
  process.env.NEXT_PUBLIC_PAYMENT_SERVICE_URL ?? "http://127.0.0.1:8003";

const nav = {
  replace: vi.fn(),
  search: new URLSearchParams(),
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => nav.search,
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

const TEST_TENANT = "00000000-0000-0000-0000-000000000001";
const originalLocation = window.location;

describe("PaymentsPage", () => {
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    nav.replace.mockClear();
    nav.search = new URLSearchParams();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
  });

  it("shows billing records from payment-service (MSW)", async () => {
    nav.search = new URLSearchParams();
    renderPage();
    await waitFor(() => {
      expect(screen.getAllByText("succeeded").length).toBeGreaterThan(0);
    });
    expect(screen.getByText("cs_test_paid_1")).toBeInTheDocument();
    expect(screen.getByText("pending")).toBeInTheDocument();
    expect(screen.getByText("in_test_paid_1")).toBeInTheDocument();
    expect(screen.getAllByText("usage_meter").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Record usage/i })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Start Stripe Checkout/i })
    ).toBeInTheDocument();
  });

  it("starts Stripe Checkout and redirects to the hosted URL", async () => {
    nav.search = new URLSearchParams();
    const hrefs: string[] = [];
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        origin: "http://localhost:3000",
        get href() {
          return "http://localhost:3000/dashboard/payments";
        },
        set href(next: string) {
          hrefs.push(next);
        },
      },
    });

    const user = userEvent.setup();
    renderPage();
    await waitFor(() =>
      expect(screen.getByLabelText(/Stripe price id/i)).toBeInTheDocument()
    );
    await user.type(screen.getByLabelText(/Stripe price id/i), "price_test_ui");
    const startButtons = screen.getAllByRole("button", {
      name: /Start Stripe Checkout/i,
    });
    const enabled = startButtons.find(
      (btn) => !(btn as HTMLButtonElement).disabled
    );
    await user.click(enabled ?? startButtons[0]!);
    await waitFor(() => {
      expect(hrefs[0]).toBe("https://checkout.stripe.com/c/pay/cs_test_new_1");
    });
  });

  it("shows returned checkout status from the billing record API", async () => {
    nav.search = new URLSearchParams("checkout=success");
    sessionStorage.clear();
    rememberPendingCheckoutBillingId(
      "dddddddd-dddd-dddd-dddd-dddddddd0001",
      TEST_TENANT
    );
    renderPage();
    await waitFor(() => {
      expect(
        screen.getByText(/Returned from Stripe Checkout/i)
      ).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(
        screen.getByText(/billing dddddddd-dddd-dddd-dddd-dddddddd0001 is succeeded/i)
      ).toBeInTheDocument();
    });
    expect(nav.replace).toHaveBeenCalledWith("/dashboard/payments");
  });

  it("shows an error when the returned billing record cannot be loaded", async () => {
    nav.search = new URLSearchParams("checkout=success");
    sessionStorage.clear();
    rememberPendingCheckoutBillingId(
      "ffffffff-ffff-ffff-ffff-ffffffffffff",
      TEST_TENANT
    );
    server.use(
      http.get(
        `${PAY_BASE}/api/v1/payments/billing-records/:billing_record_id`,
        () => HttpResponse.json({ detail: "not found" }, { status: 404 })
      )
    );
    renderPage();
    await waitFor(() => {
      expect(
        screen.getByText(/could not load billing ffffffff-ffff-ffff-ffff-ffffffffffff for this tenant/i)
      ).toBeInTheDocument();
    });
  });
});
