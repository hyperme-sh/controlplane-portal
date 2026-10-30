import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AclPage } from "@/app/dashboard/acl/acl-page";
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

function renderAcl() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthTransportProvider>
        <TenantProvider>
          <AclPage />
        </TenantProvider>
      </AuthTransportProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
});

describe("AclPage", () => {
  it("shows empty states for shares and Casbin policies", async () => {
    renderAcl();
    await waitFor(() => {
      expect(
        screen.getByText(
          /No SociACL shares for this tenant yet/i
        )
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText("No Casbin policies for this tenant yet.")
    ).toBeInTheDocument();
    expect(screen.getByText("SociACL policy builder")).toBeInTheDocument();
  });

  it("lists tenant shares from acl-service without raw tokens", async () => {
    server.use(
      http.get(`${ACL_BASE}/api/v1/acl/sociacl/shares`, () =>
        HttpResponse.json([
          {
            share_id: "77777777-7777-7777-7777-777777777777",
            token_prefix: "deadbeef",
            mode: "release_if_match",
            active: true,
            resource_kind: "attribute_bundle",
            resource_descriptor: { label: "orientation" },
            predicate: {
              min_verification_level: 2,
              max_distance_km: 16.1,
            },
            expires_at: null,
            uses_remaining: null,
          },
        ])
      )
    );
    renderAcl();
    await waitFor(() => {
      expect(screen.getByText("deadbeef")).toBeInTheDocument();
    });
    expect(screen.getByText("attribute_bundle")).toBeInTheDocument();
    expect(screen.getByText("v≥2, ≤16.1km")).toBeInTheDocument();
    expect(
      screen.queryByText("tok_preview_share_xxxxxxxx")
    ).not.toBeInTheDocument();
  });

  it("creates a share and live-evaluates allow/deny with a reason", async () => {
    const user = userEvent.setup();
    const RAW = "tok_preview_share_xxxxxxxx";
    const shares: Record<string, unknown>[] = [];
    type EvaluateBody = { token?: string; context?: { verification_level?: number } };
    const captured: { evaluateBody?: EvaluateBody } = {};

    server.use(
      http.get(`${ACL_BASE}/api/v1/acl/sociacl/shares`, () =>
        HttpResponse.json(shares)
      ),
      http.post(`${ACL_BASE}/api/v1/acl/sociacl/shares`, async ({ request }) => {
        const body = (await request.json()) as {
          mode: string;
          resource_kind: string;
          predicate: { min_verification_level?: number };
        };
        shares.push({
          share_id: "77777777-7777-7777-7777-777777777777",
          token_prefix: "abcd1234",
          mode: body.mode,
          active: true,
          resource_kind: body.resource_kind,
          resource_descriptor: {},
          predicate: body.predicate,
          expires_at: null,
          uses_remaining: null,
        });
        return HttpResponse.json(
          {
            share_id: "77777777-7777-7777-7777-777777777777",
            token: RAW,
            public: {
              share_id: "77777777-7777-7777-7777-777777777777",
              mode: body.mode,
              active: true,
              resource_kind: body.resource_kind,
              expires_at: null,
              uses_remaining: null,
            },
          },
          { status: 201 }
        );
      }),
      http.post(`${ACL_BASE}/api/v1/acl/sociacl/evaluate`, async ({ request }) => {
        const evaluateBody = (await request.json()) as EvaluateBody;
        captured.evaluateBody = evaluateBody;
        if ((evaluateBody.context?.verification_level ?? 0) < 2) {
          return HttpResponse.json({
            decision: "deny",
            reason_code: "verification_level",
            matched_predicates: [],
          });
        }
        return HttpResponse.json({
          decision: "allow",
          reason_code: "released",
          matched_predicates: ["min_verification_level"],
        });
      })
    );

    renderAcl();
    await waitFor(() => {
      expect(screen.getByText("SociACL policy builder")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "4. Preview" }));
    await user.click(screen.getByRole("button", { name: /Evaluate preview/i }));

    await waitFor(() => {
      expect(screen.getByText("Deny")).toBeInTheDocument();
    });
    expect(screen.getByText(/verification_level/)).toBeInTheDocument();
    expect(captured.evaluateBody?.token).toBe(RAW);
    expect(screen.getByText("abcd1234")).toBeInTheDocument();
    expect(screen.queryByText(RAW)).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText(/Simulated viewer verification/i));
    await user.type(screen.getByLabelText(/Simulated viewer verification/i), "3");
    await user.click(screen.getByRole("button", { name: /Evaluate preview/i }));
    await waitFor(() => {
      expect(screen.getByText("Allow")).toBeInTheDocument();
    });
    expect(screen.getByText(/released/)).toBeInTheDocument();
  });
});
