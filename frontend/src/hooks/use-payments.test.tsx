import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { setGatewayAuthSnapshot } from "@/lib/gateway-openapi";
import { CHECKOUT_NEEDS_TENANT_SESSION } from "@/lib/tenant-session";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

import {
  consumePendingCheckoutBillingId,
  rememberPendingCheckoutBillingId,
  useBillingRecords,
  useCreateStripeCheckout,
} from "./use-payments";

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

describe("useCreateStripeCheckout", () => {
  it("creates a checkout session and remembers the billing record id", async () => {
    sessionStorage.clear();
    let posted: unknown;
    server.use(
      http.post(
        `${PAY_BASE}/api/v1/payments/stripe/checkout-sessions`,
        async ({ request }) => {
          posted = await request.json();
          return HttpResponse.json(
            {
              stripe_session_id: "cs_test_hook_1",
              billing_record_id: "eeeeeeee-eeee-eeee-eeee-eeeeeeee0001",
              checkout_url: "https://checkout.stripe.com/c/pay/cs_test_hook_1",
            },
            { status: 201 }
          );
        }
      )
    );

    const { result } = renderHook(() => useCreateStripeCheckout(), { wrapper });
    await result.current.mutateAsync({
      priceId: "price_test_1",
      mode: "payment",
      successUrl: "http://localhost:3000/dashboard/payments?checkout=success",
      cancelUrl: "http://localhost:3000/dashboard/payments?checkout=canceled",
    });

    expect(posted).toEqual({
      mode: "payment",
      price_id: "price_test_1",
      success_url: "http://localhost:3000/dashboard/payments?checkout=success",
      cancel_url: "http://localhost:3000/dashboard/payments?checkout=canceled",
    });
    expect(
      consumePendingCheckoutBillingId("00000000-0000-0000-0000-000000000001")
    ).toBe("eeeeeeee-eeee-eeee-eeee-eeeeeeee0001");
  });

  it("blocks checkout without a tenant-session JWT", async () => {
    setGatewayAuthSnapshot({
      mode: "api_key",
      accessToken: null,
      apiKey: "prefix.secret",
      tenantId: "00000000-0000-0000-0000-000000000001",
      tokenKind: "api_key",
    });
    const { result } = renderHook(() => useCreateStripeCheckout(), { wrapper });
    await expect(
      result.current.mutateAsync({ priceId: "price_test_1" })
    ).rejects.toThrow(CHECKOUT_NEEDS_TENANT_SESSION);
  });
});

describe("pending checkout sessionStorage", () => {
  const tenantA = "00000000-0000-0000-0000-000000000001";
  const tenantB = "00000000-0000-0000-0000-000000000002";

  it("stores and consumes a billing record id once for the same tenant", () => {
    sessionStorage.clear();
    rememberPendingCheckoutBillingId(
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001",
      tenantA
    );
    expect(consumePendingCheckoutBillingId(tenantA)).toBe(
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001"
    );
    expect(consumePendingCheckoutBillingId(tenantA)).toBeNull();
  });

  it("ignores a pending checkout stored for another tenant", () => {
    sessionStorage.clear();
    rememberPendingCheckoutBillingId(
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001",
      tenantA
    );
    expect(consumePendingCheckoutBillingId(tenantB)).toBeNull();
  });

  it("drops a legacy unscoped billing id instead of returning it", () => {
    sessionStorage.clear();
    sessionStorage.setItem(
      "panopticon.payments.pending_checkout",
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001"
    );
    expect(consumePendingCheckoutBillingId(tenantA)).toBeNull();
  });
});
