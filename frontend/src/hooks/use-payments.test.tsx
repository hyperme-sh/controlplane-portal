import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

import { useBillingRecords, useSettleUsdcTestCredit } from "./use-payments";

const PAY_BASE =
  process.env.NEXT_PUBLIC_PAYMENT_SERVICE_URL ?? "http://127.0.0.1:8003";

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "tok" },
    status: "authenticated",
  }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>{children}</TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("useBillingRecords", () => {
  it("loads billing records from payment-service (MSW)", async () => {
    const { result } = renderHook(() => useBillingRecords(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const statuses = result.current.data?.items.map((r) => r.status) ?? [];
    expect(statuses).toContain("succeeded");
    expect(statuses).toContain("pending");
    expect(statuses).toContain("recorded");
    expect(
      result.current.data?.items.some((r) => r.payment_type === "stripe_invoice")
    ).toBe(true);
    expect(result.current.data?.items[0]?.stripe_session_id).toBe(
      "cs_test_paid_1"
    );
  });
});

describe("useSettleUsdcTestCredit", () => {
  it("posts to the USDC test-credit route for the billing record", async () => {
    let path = "";
    server.use(
      http.post(
        `${PAY_BASE}/api/v1/payments/usdc/lease-payments/:billing_record_id/test-credit`,
        ({ request, params }) => {
          path = new URL(request.url).pathname;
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

    const { result } = renderHook(() => useSettleUsdcTestCredit(), { wrapper });
    const row = await result.current.mutateAsync(
      "eeeeeeee-eeee-eeee-eeee-eeeeeeee0001"
    );

    expect(path).toBe(
      "/api/v1/payments/usdc/lease-payments/eeeeeeee-eeee-eeee-eeee-eeeeeeee0001/test-credit"
    );
    expect(row.status).toBe("succeeded");
    expect(row.amount_atoms).toBe(12000000);
  });

  it("surfaces a refused test credit", async () => {
    server.use(
      http.post(
        `${PAY_BASE}/api/v1/payments/usdc/lease-payments/:billing_record_id/test-credit`,
        () => HttpResponse.json({ detail: "not found" }, { status: 404 })
      )
    );
    const { result } = renderHook(() => useSettleUsdcTestCredit(), { wrapper });
    await expect(
      result.current.mutateAsync("eeeeeeee-eeee-eeee-eeee-eeeeeeee0002")
    ).rejects.toThrow(/not found/);
  });
});
