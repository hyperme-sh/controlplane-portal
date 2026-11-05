import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setGatewayAuthSnapshot } from "@/lib/edge-openapi";
import { server } from "@/test/setup";
import { HostRegistrationApproval, type HostRegistration } from "./registration-approval";

const tenant = "00000000-0000-0000-0000-000000000001";
const requestId = "1e93e48f-707b-4cdb-aea2-7606e98900d7";
const gateway = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
const path = `/api/v1/hypermesh/host-registrations/${requestId}`;

vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: "tenant_session" }) }));
vi.mock("@/hooks/use-query-enabled", () => ({ useEdgeQueryEnabled: () => true }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: "00000000-0000-0000-0000-000000000001" }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { email: "owner@example.com" } } }) }));

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><HostRegistrationApproval requestId={requestId} /></QueryClientProvider>);
}

beforeEach(() => setGatewayAuthSnapshot({ mode: "oidc", apiKey: null, tenantId: tenant,
  tokenKind: "tenant_session", accessToken: "owner-tenant-session" }));
afterEach(() => {
  cleanup();
  setGatewayAuthSnapshot({ mode: "oidc", apiKey: null, tenantId: null, tokenKind: "none", accessToken: null });
});

describe("approval over the authenticated portal transport", () => {
  it.each([
    ["agx-large", "approve"], ["agx-large", "deny"],
    ["darwin-arm64-lab", "approve"], ["darwin-arm64-lab", "deny"],
  ] as const)("reviews %s and explicitly chooses %s without minting a token", async (classId, choice) => {
    const user = userEvent.setup();
    const experimental = classId === "darwin-arm64-lab";
    let posted: unknown;
    let minted = false;
    const body: HostRegistration = {
      request_id: requestId, tenant_id: tenant, state: "pending", host_name: "lab-host",
      class_id: classId, key_fingerprint: "sha256:installation-public-key",
      hardware: { profile: experimental ? "apple-silicon" : "jetson-agx", architecture: "arm64",
        cpu: experimental ? "Apple M4" : "ARM", gpu: experimental ? "metal accelerator" : "NVIDIA",
        system_memory_bytes: 64 * 2 ** 30, model_memory_bytes: 32 * 2 ** 30 },
      expires_at: new Date(Date.now() + 60_000).toISOString(), device_id: null,
      next_action: "Approve this installation in the dashboard before the request expires.",
    };
    function checkAuth(request: Request) {
      expect(request.headers.get("Authorization")).toBe("Bearer owner-tenant-session");
      expect(request.headers.get("X-Tenant-ID")).toBe(tenant);
    }
    server.use(
      http.get(`${gateway}${path}`, ({ request }) => { checkAuth(request); return HttpResponse.json(body); }),
      http.post(`${gateway}${path}/decision`, async ({ request }) => {
        checkAuth(request);
        posted = await request.json();
        return HttpResponse.json({ ...body, state: choice === "approve" ? "approved" : "denied",
          next_action: choice === "approve" ? "Return to the installer to finish registration." : "Registration denied." });
      }),
      http.post(`${gateway}/api/v1/hypermesh/devices`, () => { minted = true; return new HttpResponse(null, { status: 500 }); }),
    );
    setup();
    await screen.findByRole("heading", { name: "Register lab-host" });
    expect(screen.getByText(body.key_fingerprint)).toBeInTheDocument();
    expect(screen.getByText(classId)).toBeInTheDocument();
    expect(screen.getByText("64.0 GiB")).toBeInTheDocument();
    expect(screen.getByText(/You do not need to copy an enroll token/)).toBeInTheDocument();
    if (experimental) expect(screen.getByText(/certification and selling are unavailable/)).toBeInTheDocument();
    expect(posted).toBeUndefined();
    await user.click(screen.getByRole("button", { name: choice === "approve" ? "Approve this host" : "Deny registration" }));
    await waitFor(() => expect(posted).toEqual({ decision: choice }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Approve this host" })).not.toBeInTheDocument());
    expect(minted).toBe(false);
    expect(screen.queryByText(/HYPERMESH_ENROLL_TOKEN=/)).not.toBeInTheDocument();
  });
  it.each([403, 404])("does not offer a decision after an owner denial (%s)", async (status) => {
    let decisions = 0;
    server.use(
      http.get(`${gateway}${path}`, ({ request }) => {
        expect(request.headers.get("Authorization")).toBe("Bearer owner-tenant-session");
        expect(request.headers.get("X-Tenant-ID")).toBe(tenant);
        return HttpResponse.json({ detail: "Owner access denied" }, { status });
      }),
      http.post(`${gateway}${path}/decision`, () => {
        decisions += 1;
        return new HttpResponse(null, { status: 500 });
      }),
    );
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("This account cannot review or approve this installation");
    expect(screen.queryByRole("button", { name: "Approve this host" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deny registration" })).not.toBeInTheDocument();
    expect(decisions).toBe(0);
  });
});
