import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MarketplacePage } from "@/app/dashboard/marketplace/marketplace-page";
import { GatewayAuthSync } from "@/components/gateway-auth-sync";
import {
  API_KEY_STORAGE_KEY,
  AUTH_MODE_KEY,
  AuthTransportProvider,
  M2M_TOKEN_KEY,
} from "@/lib/auth-transport-context";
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
    sessionState.status = "authenticated";
    sessionStorage.removeItem(AUTH_MODE_KEY);
    sessionStorage.removeItem(API_KEY_STORAGE_KEY);
    sessionStorage.removeItem(M2M_TOKEN_KEY);
  });

  it("loads listings with API key transport (session unauthenticated)", async () => {
    sessionState.status = "unauthenticated";
    sessionStorage.setItem(AUTH_MODE_KEY, "api_key");
    sessionStorage.setItem(API_KEY_STORAGE_KEY, "prefix.secret");

    renderWithSync();
    await waitFor(() => {
      expect(screen.getByText("Test plugin")).toBeInTheDocument();
    });
  });

  it("loads listings with OAuth2 client_credentials (M2M token)", async () => {
    sessionState.status = "unauthenticated";
    sessionStorage.setItem(AUTH_MODE_KEY, "client_credentials");
    sessionStorage.setItem(M2M_TOKEN_KEY, "m2m-jwt-test");

    renderWithSync();
    await waitFor(() => {
      expect(screen.getByText("Test plugin")).toBeInTheDocument();
    });
  });
});
