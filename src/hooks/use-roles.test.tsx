import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  useAssignUserRole,
  useRemoveUserRole,
} from "@/hooks/use-role-mutations";
import { useRoles } from "@/hooks/use-roles";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";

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

describe("useRoles", () => {
  it("loads roles from the control-plane edge (MSW)", async () => {
    const { result } = renderHook(() => useRoles(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.roles.map((r) => r.name)).toEqual(["member"]);
  });
});

describe("useAssignUserRole", () => {
  it("patches assign_role on user-service", async () => {
    let path = "";
    let posted: unknown;
    server.use(
      http.patch(
        `${USER_BASE}/api/v1/users/:user_id/assign_role`,
        async ({ request }) => {
          path = new URL(request.url).pathname;
          posted = await request.json();
          return HttpResponse.json(
            {
              id: "11111111-1111-1111-1111-111111111111",
              tenant_id: "00000000-0000-0000-0000-000000000001",
              email: "alice@example.com",
              first_name: "Alice",
              last_name: "User",
              gender: "unspecified",
              is_active: true,
              deleted_at: null,
              sociacl_attributes: null,
              role_id: "33333333-3333-3333-3333-333333333333",
            },
            { status: 202 }
          );
        }
      )
    );
    const { result } = renderHook(() => useAssignUserRole(), { wrapper });
    await result.current.mutateAsync({
      user_id: "11111111-1111-1111-1111-111111111111",
      role_id: "33333333-3333-3333-3333-333333333333",
    });
    expect(path).toBe(
      "/api/v1/users/11111111-1111-1111-1111-111111111111/assign_role"
    );
    expect(posted).toEqual({
      role_id: "33333333-3333-3333-3333-333333333333",
    });
  });
});

describe("useRemoveUserRole", () => {
  it("patches remove_role on user-service", async () => {
    let path = "";
    let posted: unknown;
    server.use(
      http.patch(
        `${USER_BASE}/api/v1/users/:user_id/remove_role`,
        async ({ request }) => {
          path = new URL(request.url).pathname;
          posted = await request.json();
          return HttpResponse.json(
            {
              id: "11111111-1111-1111-1111-111111111111",
              tenant_id: "00000000-0000-0000-0000-000000000001",
              email: "alice@example.com",
              first_name: "Alice",
              last_name: "User",
              gender: "unspecified",
              is_active: true,
              deleted_at: null,
              sociacl_attributes: null,
              role_id: null,
            },
            { status: 202 }
          );
        }
      )
    );
    const { result } = renderHook(() => useRemoveUserRole(), { wrapper });
    await result.current.mutateAsync({
      user_id: "11111111-1111-1111-1111-111111111111",
      role_id: "33333333-3333-3333-3333-333333333333",
    });
    expect(path).toBe(
      "/api/v1/users/11111111-1111-1111-1111-111111111111/remove_role"
    );
    expect(posted).toEqual({
      role_id: "33333333-3333-3333-3333-333333333333",
    });
  });
});
