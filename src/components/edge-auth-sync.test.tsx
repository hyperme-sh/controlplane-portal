import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor, screen, act } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OperatorNavigation } from "./operator-navigation";
import { EdgeAuthSync } from "./edge-auth-sync";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { getEdgeAuthSnapshot, getServiceClient } from "@/lib/edge-openapi";
import { TenantProvider, TENANT_STORAGE_KEY } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const GW_BASE = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";

const authState = vi.hoisted(() => ({ status: "authenticated" }));

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({
    data: { user: { email: "t@test.com" }, accessToken: "keycloak-jwt" },
    status: authState.status,
  }),
}));

function renderSync(children?: React.ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const tree = () => (
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <EdgeAuthSync>{children}</EdgeAuthSync>
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
  const view = render(tree());
  return { ...view, refresh: () => view.rerender(tree()) };
}

describe("EdgeAuthSync", () => {
  it("updates operator navigation when a deferred exchange completes and clears it on sign-out", async () => {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const token = `header.${btoa(JSON.stringify({ permissions: ["operator:console", "operator:program"] }))}.signature`;
    server.use(http.post(`${GW_BASE}/auth/switch-tenant`, async () => {
      await held;
      return HttpResponse.json({ access_token: token, expires_in: 300 });
    }));
    localStorage.setItem(TENANT_STORAGE_KEY, "00000000-0000-0000-0000-000000000001");
    const view = renderSync(<OperatorNavigation />);
    expect(screen.queryByRole("navigation", { name: "Network administration" })).not.toBeInTheDocument();
    await act(async () => { release(); });
    expect(await screen.findByRole("link", { name: "Benchmark review" })).toBeInTheDocument();
    authState.status = "unauthenticated";
    view.refresh();
    expect(screen.queryByRole("navigation", { name: "Network administration" })).not.toBeInTheDocument();
    view.unmount();
  });
  it("keeps the tenant session during an in-flight valid-token refresh", async () => {
    let calls = 0;
    server.use(http.post(`${GW_BASE}/auth/switch-tenant`, () => {
      calls++; return HttpResponse.json({ access_token: "scoped", expires_in: 300 });
    }));
    localStorage.setItem(TENANT_STORAGE_KEY, "00000000-0000-0000-0000-000000000001");
    const view = renderSync();
    await waitFor(() => expect(getEdgeAuthSnapshot().accessToken).toBe("scoped"));
    authState.status = "loading";
    view.refresh();
    expect(getEdgeAuthSnapshot().accessToken).toBe("scoped");
    expect(getEdgeAuthSnapshot().tokenKind).toBe("tenant_session");
    expect(calls).toBe(1);
    authState.status = "unauthenticated";
    view.refresh();
    expect(getEdgeAuthSnapshot().accessToken).toBeNull();
    view.unmount();
  });
  it("renews a rejected tenant JWT without rejecting the valid OIDC session", async () => {
    let exchanges = 0;
    const login = vi.fn();
    window.addEventListener("portal:reauthenticate", login);
    server.use(
      http.post(`${GW_BASE}/auth/switch-tenant`, () => {
        exchanges++;
        return HttpResponse.json({ access_token: `scoped-${exchanges}`, expires_in: 300 });
      }),
      http.get(`${GW_BASE}/api/v1/me/portal-controls`, () => new HttpResponse(null, { status: 401 })),
    );
    localStorage.setItem(TENANT_STORAGE_KEY, "00000000-0000-0000-0000-000000000001");
    const view = renderSync();
    try {
      await waitFor(() => expect(getEdgeAuthSnapshot().accessToken).toBe("scoped-1"));
      await act(async () => { await getServiceClient(GW_BASE).GET("/api/v1/me/portal-controls"); });
      await waitFor(() => expect(getEdgeAuthSnapshot().accessToken).toBe("scoped-2"));
      expect(login).not.toHaveBeenCalled();
      expect(exchanges).toBe(2);
      await act(async () => { await getServiceClient(GW_BASE).GET("/api/v1/me/portal-controls"); });
      expect(exchanges).toBe(2);
      expect(getEdgeAuthSnapshot().accessToken).toBe("scoped-2");
      expect(login).not.toHaveBeenCalled();
    } finally {
      view.unmount();
      window.removeEventListener("portal:reauthenticate", login);
    }
  });
  it("renews a tenant session before it expires", async () => {
    let calls = 0;
    server.use(http.post(`${GW_BASE}/auth/switch-tenant`, () => {
      calls += 1;
      return HttpResponse.json({ access_token: `renewed-${calls}`, expires_in: calls === 1 ? 31 : 300 });
    }));
    localStorage.setItem(TENANT_STORAGE_KEY, "00000000-0000-0000-0000-000000000001");
    const { unmount } = renderSync();
    await waitFor(() => expect(getEdgeAuthSnapshot().accessToken).toBe("renewed-1"));
    await waitFor(() => expect(getEdgeAuthSnapshot().accessToken).toBe("renewed-2"), { timeout: 4000 });
    expect(calls).toBe(2);
    unmount();
  });
  afterEach(() => {
    localStorage.clear();
    authState.status = "authenticated";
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
