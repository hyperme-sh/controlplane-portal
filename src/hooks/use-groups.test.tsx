import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { useAddGroupMember } from "@/hooks/use-group-mutations";
import { useGroup, useGroupsList } from "@/hooks/use-groups";
import {
  useCreateOrganization,
  useOrganizationsList,
} from "@/hooks/use-organizations";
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

describe("useGroupsList", () => {
  it("loads groups from user-service (MSW)", async () => {
    const { result } = renderHook(
      () => useGroupsList({ limit: 50, offset: 0 }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.items.map((g) => g.name)).toEqual([
      "Ops",
      "host",
      "renter",
      "billing",
      "ir",
      "ir_export",
    ]);
  });
});

describe("useGroup", () => {
  it("loads one group by id", async () => {
    const { result } = renderHook(
      () => useGroup("22222222-2222-2222-2222-222222222222"),
      { wrapper }
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.name).toBe("Ops");
  });
});

describe("useOrganizationsList", () => {
  it("loads organizations from user-service (MSW)", async () => {
    const { result } = renderHook(
      () => useOrganizationsList({ limit: 50, offset: 0 }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.items.map((o) => o.legal_name)).toEqual([
      "Acme LLC",
    ]);
  });
});

describe("useCreateOrganization", () => {
  it("posts legal_name to user-service", async () => {
    let posted: unknown;
    server.use(
      http.post(`${USER_BASE}/api/v1/organizations`, async ({ request }) => {
        posted = await request.json();
        return HttpResponse.json(
          {
            id: "55555555-5555-5555-5555-555555555555",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            legal_name: "Hook Org",
          },
          { status: 201 }
        );
      })
    );
    const { result } = renderHook(() => useCreateOrganization(), { wrapper });
    await result.current.mutateAsync({ legal_name: "Hook Org" });
    expect(posted).toEqual({ legal_name: "Hook Org" });
  });
});

describe("useAddGroupMember", () => {
  it("posts membership to user-service", async () => {
    let path = "";
    server.use(
      http.post(
        `${USER_BASE}/api/v1/users/:user_id/groups/:group_id`,
        ({ request }) => {
          path = new URL(request.url).pathname;
          return HttpResponse.json(
            { id: "66666666-6666-6666-6666-666666666666" },
            { status: 201 }
          );
        }
      )
    );
    const { result } = renderHook(() => useAddGroupMember(), { wrapper });
    await result.current.mutateAsync({
      user_id: "11111111-1111-1111-1111-111111111111",
      group_id: "22222222-2222-2222-2222-222222222222",
    });
    expect(path).toBe(
      "/api/v1/users/11111111-1111-1111-1111-111111111111/groups/22222222-2222-2222-2222-222222222222"
    );
  });
});
