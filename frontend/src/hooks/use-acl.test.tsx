import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  useCreateSociaclShare,
  useSociaclEvaluate,
  useSociaclShares,
} from "@/hooks/use-acl";
import { AuthTransportProvider } from "@/lib/auth-transport-context";
import { TenantProvider } from "@/lib/tenant-context";
import { server } from "@/test/setup";

const ACL_BASE =
  process.env.NEXT_PUBLIC_ACL_SERVICE_URL ?? "http://127.0.0.1:8004";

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

describe("useSociaclShares", () => {
  it("lists shares for the current tenant (MSW)", async () => {
    server.use(
      http.get(`${ACL_BASE}/api/v1/acl/sociacl/shares`, () =>
        HttpResponse.json([
          {
            share_id: "77777777-7777-7777-7777-777777777777",
            token_prefix: "cafebabe",
            mode: "release_if_match",
            active: true,
            resource_kind: "user",
            resource_descriptor: {},
            predicate: { min_vouch_count: 1 },
          },
        ])
      )
    );
    const { result } = renderHook(() => useSociaclShares(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0]?.token_prefix).toBe("cafebabe");
    expect(JSON.stringify(result.current.data)).not.toMatch(/token":/);
  });
});

describe("useCreateSociaclShare", () => {
  it("posts a composed share to acl-service", async () => {
    let posted: unknown;
    server.use(
      http.post(`${ACL_BASE}/api/v1/acl/sociacl/shares`, async ({ request }) => {
        posted = await request.json();
        return HttpResponse.json(
          {
            share_id: "77777777-7777-7777-7777-777777777777",
            token: "tok_preview_share_xxxxxxxx",
            public: {
              share_id: "77777777-7777-7777-7777-777777777777",
              mode: "release_if_match",
              active: true,
              resource_kind: "attribute_bundle",
              expires_at: null,
              uses_remaining: null,
            },
          },
          { status: 201 }
        );
      })
    );
    const { result } = renderHook(() => useCreateSociaclShare(), { wrapper });
    result.current.mutate({
      resource_kind: "attribute_bundle",
      predicate: { min_verification_level: 2 },
      mode: "release_if_match",
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(posted).toMatchObject({
      resource_kind: "attribute_bundle",
      mode: "release_if_match",
    });
    expect(result.current.data?.token).toBe("tok_preview_share_xxxxxxxx");
  });
});

describe("useSociaclEvaluate", () => {
  it("returns allow/deny and reason from evaluate", async () => {
    server.use(
      http.post(`${ACL_BASE}/api/v1/acl/sociacl/evaluate`, async () =>
        HttpResponse.json({
          decision: "deny",
          reason_code: "distance_required",
          matched_predicates: ["min_verification_level"],
        })
      )
    );
    const { result } = renderHook(() => useSociaclEvaluate(), { wrapper });
    result.current.mutate({
      token: "tok_preview_share_xxxxxxxx",
      context: { verification_level: 3 },
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({
      decision: "deny",
      reason_code: "distance_required",
      matched_predicates: ["min_verification_level"],
    });
  });
});
