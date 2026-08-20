import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RolesPage } from "@/app/dashboard/roles/roles-page";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
const GW_BASE = process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://127.0.0.1:8000";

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
          <RolesPage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

describe("RolesPage", () => {
  afterEach(() => {
    cleanup();
  });

  it("lists tenant roles and current user assignments (MSW)", async () => {
    renderPage();
    await waitFor(() => {
      expect(screen.getAllByText("member").length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Assign$/i })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Unassign$/i })
    ).toBeInTheDocument();
  });

  it("shows empty states when the tenant has no roles or users", async () => {
    server.use(
      http.get(`${GW_BASE}/api/v1/roles/`, () =>
        HttpResponse.json({
          roles: [],
          skip: 0,
          limit: 100,
          total: 0,
          has_previous: false,
          has_next: false,
        })
      ),
      http.get(`${USER_BASE}/api/v1/users`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 })
      )
    );
    renderPage();
    await waitFor(() => {
      expect(
        screen.getByText("No roles for this tenant yet.")
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText("No users for this tenant yet.")
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Add a user and a role in this tenant before assigning/i
      )
    ).toBeInTheDocument();
  });
});
