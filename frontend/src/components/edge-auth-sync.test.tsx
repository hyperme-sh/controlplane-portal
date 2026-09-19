import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EdgeAuthSync } from "./edge-auth-sync";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { getEdgeAuthSnapshot } from "@/lib/edge-openapi";
import { TenantProvider, TENANT_STORAGE_KEY } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const GW_BASE = process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://127.0.0.1:8000";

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
          <EdgeAuthSync />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("EdgeAuthSync", () => {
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
      expect(getEdgeAuthSnapshot().accessToken).toBe(
        "tenant-session:00000000-0000-0000-0000-000000000001"
      );
    });
    expect(getEdgeAuthSnapshot().tokenKind).toBe("tenant_session");
    expect(getEdgeAuthSnapshot().tenantId).toBe(
      "00000000-0000-0000-0000-000000000001"
    );
    unmount();
  });

  it("does not put the raw OIDC token on the snapshot while switch is in flight", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(`${GW_BASE}/auth/switch-tenant`, async () => {
        await held;
        return HttpResponse.json({
          access_token: "tenant-session:00000000-0000-0000-0000-000000000001",
        });
      })
    );
    localStorage.setItem(
      TENANT_STORAGE_KEY,
      "00000000-0000-0000-0000-000000000001"
    );
    const { unmount } = renderSync();
    await waitFor(() => {
      expect(getEdgeAuthSnapshot().tenantId).toBe(
        "00000000-0000-0000-0000-000000000001"
      );
    });
    expect(getEdgeAuthSnapshot().accessToken).not.toBe("keycloak-jwt");
    expect(getEdgeAuthSnapshot().tokenKind).toBe("none");
    release();
    await waitFor(() => {
      expect(getEdgeAuthSnapshot().tokenKind).toBe("tenant_session");
    });
    unmount();
  });

  it("keeps a 403 membership miss off the snapshot instead of falling back to OIDC", async () => {
    server.use(
      http.post(`${GW_BASE}/auth/switch-tenant`, () =>
        HttpResponse.json(
          { error: "Not a member of this tenant" },
          { status: 403 }
        )
      )
    );
    localStorage.setItem(
      TENANT_STORAGE_KEY,
      "00000000-0000-0000-0000-000000000001"
    );
    const { unmount } = renderSync();
    await waitFor(() => {
      expect(getEdgeAuthSnapshot().tokenKind).toBe("none");
    });
    expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    expect(getEdgeAuthSnapshot().accessToken).not.toBe("keycloak-jwt");
    unmount();
  });
});
