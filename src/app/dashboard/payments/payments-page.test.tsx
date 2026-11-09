import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PaymentsPage } from "@/app/dashboard/payments/payments-page";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";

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
          <PaymentsPage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("PaymentsPage", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows billing records from payment-service (MSW)", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getAllByText("succeeded").length).toBeGreaterThan(0);
    });
    expect(screen.queryByText("cs_test_paid_1")).not.toBeInTheDocument();
    expect(screen.getByText("pending")).toBeInTheDocument();
    expect(screen.queryByText("in_test_paid_1")).not.toBeInTheDocument();
    expect(screen.getAllByText("usage_meter").length).toBeGreaterThan(0);
    fireEvent.click(within(screen.getByRole("row", { name: /succeeded.*2500/i })).getByRole("button", { name: "Select commitment" }));
    expect(screen.getByLabelText("Commitment billing record id")).toHaveValue("dddddddd-dddd-dddd-dddd-dddddddd0001");
    expect(screen.getByRole("button", { name: /Record usage/i })).toBeEnabled();
  });

  it("has no card checkout entry point", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getAllByText("succeeded").length).toBeGreaterThan(0);
    });
    expect(
      screen.queryByRole("button", { name: /Stripe Checkout/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Stripe price id/i)).not.toBeInTheDocument();
  });
});
