import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GatewayAuthSync } from "./gateway-auth-sync";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { getGatewayAuthSnapshot } from "@/lib/gateway-openapi";
import { TenantProvider, TENANT_STORAGE_KEY } from "@/lib/tenant-context";

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "keycloak-jwt" },
    status: "authenticated",
  }),
}));

function renderSync() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <GatewayAuthSync />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("GatewayAuthSync", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("exchanges Keycloak token for a tenant-session JWT after tenant select", async () => {
    localStorage.setItem(
      TENANT_STORAGE_KEY,
      "00000000-0000-0000-0000-000000000001"
    );
    const { unmount } = renderSync();
    await waitFor(() => {
      expect(getGatewayAuthSnapshot().accessToken).toBe(
        "tenant-session:00000000-0000-0000-0000-000000000001"
      );
    });
    expect(getGatewayAuthSnapshot().tenantId).toBe(
      "00000000-0000-0000-0000-000000000001"
    );
    unmount();
  });
});
