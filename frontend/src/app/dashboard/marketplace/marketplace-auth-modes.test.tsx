import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MarketplacePage } from "@/app/dashboard/marketplace/marketplace-page";
import { GatewayAuthSync } from "@/components/gateway-auth-sync";
import {
  API_KEY_STORAGE_KEY,
  AUTH_MODE_KEY,
  AuthTransportProvider,
  M2M_TOKEN_KEY,
} from "@/lib/auth-transport-context";
import { checkoutMayStart } from "@/lib/tenant-session";
import { TenantProvider } from "@/lib/tenant-context";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const sessionState = vi.hoisted(() => ({
  status: "authenticated" as "authenticated" | "unauthenticated",
  accessToken: "session-jwt",
}));

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () =>
    sessionState.status === "authenticated"
      ? {
          data: {
            user: { email: "t@test.com" },
            accessToken: sessionState.accessToken,
          },
          status: "authenticated" as const,
        }
      : { data: null, status: "unauthenticated" as const },
}));

function renderWithSync() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <GatewayAuthSync />
          <MarketplacePage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("MarketplacePage auth transports", () => {
  beforeEach(() => {
    sessionStorage.removeItem(AUTH_MODE_KEY);
    sessionStorage.removeItem(API_KEY_STORAGE_KEY);
    sessionStorage.removeItem(M2M_TOKEN_KEY);
  });

  afterEach(() => {
    cleanup();
    sessionState.status = "authenticated";
    sessionStorage.removeItem(AUTH_MODE_KEY);
    sessionStorage.removeItem(API_KEY_STORAGE_KEY);
    sessionStorage.removeItem(M2M_TOKEN_KEY);
  });

  it("loads listings with OIDC after leftover API-key / M2M storage is ignored", async () => {
    sessionStorage.setItem(AUTH_MODE_KEY, "api_key");
    sessionStorage.setItem(API_KEY_STORAGE_KEY, "prefix.secret");
    sessionStorage.setItem(M2M_TOKEN_KEY, "m2m-jwt-test");

    renderWithSync();
    await waitFor(() => {
      expect(screen.getByText("Test plugin")).toBeInTheDocument();
    });
    expect(sessionStorage.getItem(API_KEY_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(M2M_TOKEN_KEY)).toBeNull();
    expect(sessionStorage.getItem(AUTH_MODE_KEY)).toBe("oidc");
  });

  it("does not treat leftover API-key or M2M storage as a money-capable session", async () => {
    sessionState.status = "unauthenticated";
    sessionStorage.setItem(AUTH_MODE_KEY, "api_key");
    sessionStorage.setItem(API_KEY_STORAGE_KEY, "prefix.secret");
    sessionStorage.setItem(M2M_TOKEN_KEY, "m2m-jwt-test");

    renderWithSync();
    await waitFor(() => {
      expect(sessionStorage.getItem(API_KEY_STORAGE_KEY)).toBeNull();
    });
    expect(screen.queryByText("Test plugin")).not.toBeInTheDocument();
    expect(
      checkoutMayStart({
        mode: "api_key",
        accessToken: null,
        apiKey: "prefix.secret",
        tenantId: "00000000-0000-0000-0000-000000000001",
        tokenKind: "api_key",
      })
    ).toBe(false);
  });
});
