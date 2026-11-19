import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { hypermeshFetch, PortalFetchError } from "@/lib/portal-fetch";
import { HostRegistrationApproval, type HostRegistration } from "./registration-approval";

const auth = vi.hoisted(() => ({ enabled: true, tokenKind: "tenant_session" }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: auth.tokenKind }) }));
vi.mock("@/hooks/use-query-enabled", () => ({ useEdgeQueryEnabled: () => auth.enabled }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: "tenant" }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { email: "owner@example.com" } } }) }));
vi.mock("@/lib/portal-fetch", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/portal-fetch")>(), hypermeshFetch: vi.fn() }));

function body(state: HostRegistration["state"] = "pending"): HostRegistration {
  return {
    request_id: "request", tenant_id: "tenant", state, host_name: "new-host",
    class_id: "agx-large", key_fingerprint: "abc123",
    hardware: { profile: "jetson-agx", architecture: "arm64", cpu: "ARM",
      gpu: "NVIDIA", system_memory_bytes: 64 * 2 ** 30, model_memory_bytes: 32 * 2 ** 30 },
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    device_id: state === "completed" ? "device" : null,
    next_action: state === "pending" ? "Approve in dashboard." : "Return to the installer.",
  };
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><HostRegistrationApproval requestId="request" /></QueryClientProvider>);
  return client;
}

beforeEach(() => { auth.enabled = true; auth.tokenKind = "tenant_session"; vi.mocked(hypermeshFetch).mockReset(); });
afterEach(cleanup);

describe("host installation approval", () => {
  it("shows actual hardware and requires an explicit approval", async () => {
    vi.mocked(hypermeshFetch).mockResolvedValueOnce(body()).mockResolvedValue(body("approved"));
    setup();
    expect(await screen.findByRole("heading", { name: "Register new-host" })).toBeInTheDocument();
    expect(screen.getByText("64.0 GiB")).toBeInTheDocument();
    expect(screen.getByText(/Approval does not certify/)).toBeInTheDocument();
    expect(hypermeshFetch).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Approve this host" }));
    await waitFor(() => expect(hypermeshFetch).toHaveBeenCalledWith(
      "/api/v1/hypermesh/host-registrations/request/decision",
      { method: "POST", body: JSON.stringify({ decision: "approve" }) },
    ));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Approve this host" })).not.toBeInTheDocument());
  });

  it("allows denial without registering a device", async () => {
    vi.mocked(hypermeshFetch).mockResolvedValueOnce(body()).mockResolvedValue(body("denied"));
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "Deny registration" }));
    await waitFor(() => expect(hypermeshFetch).toHaveBeenCalledWith(
      "/api/v1/hypermesh/host-registrations/request/decision",
      { method: "POST", body: JSON.stringify({ decision: "deny" }) },
    ));
  });

  it.each(["denied", "expired", "completed", "retired"] as const)("does not offer approval for %s requests", async (state) => {
    vi.mocked(hypermeshFetch).mockResolvedValue(body(state));
    setup();
    await screen.findByRole("heading");
    expect(screen.queryByRole("button", { name: "Approve this host" })).not.toBeInTheDocument();
  });

  it("requires authentication before fetching or showing a request", () => {
    auth.enabled = false;
    setup();
    expect(screen.getByText(/select the host organization scope/)).toBeInTheDocument();
    expect(hypermeshFetch).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Continue host setup" })).toHaveAttribute(
      "href", "/dashboard/hypermesh/enroll?as=host&next=%2Fdashboard%2Fhypermesh%2Fhost%2Fapprove%2Frequest",
    );
  });

  it("does not approve on a failed request or account mismatch", async () => {
    vi.mocked(hypermeshFetch).mockRejectedValue(new Error("Registration not found"));
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("Registration not found");
    expect(screen.queryByRole("button", { name: "Approve this host" })).not.toBeInTheDocument();
  });

  it.each([403, 404])("explains owner/tenant access after HTTP %s while preserving approval continuation", async (status) => {
    vi.mocked(hypermeshFetch).mockRejectedValue(new PortalFetchError("Access unavailable", status));
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("A renter-only account cannot approve hosts");
    expect(screen.queryByRole("button", { name: "Approve this host" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue host setup" })).toHaveAttribute(
      "href", "/dashboard/hypermesh/enroll?as=host&next=%2Fdashboard%2Fhypermesh%2Fhost%2Fapprove%2Frequest");
    expect(screen.queryByRole("link", { name: "Register a box" })).not.toBeInTheDocument();
  });

  it("keeps completed experimental enrollment distinct from certification and the host console", async () => {
    vi.mocked(hypermeshFetch).mockResolvedValue({ ...body("completed"), class_id: "darwin-arm64-lab" });
    setup();
    expect(await screen.findByText(/Experimental host enrolled and paused/)).toHaveAttribute("role", "status");
    expect(screen.getByText(/certification and selling are unavailable/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Hypermesh" })).toHaveAttribute("href", "/dashboard/hypermesh");
    expect(screen.queryByRole("button", { name: "Approve this host" })).not.toBeInTheDocument();
  });
});

it("returns to sign-in instead of offering retry for expired authentication", async () => {
  vi.mocked(hypermeshFetch).mockRejectedValue(new PortalFetchError("expired", 401));
  setup();
  expect(await screen.findByText("Returning to sign-in…")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
});

it("waits for tenant authentication before fetching approval", () => {
  auth.tokenKind = "none";
  setup();
  expect(screen.getByText("Connecting your account…")).toBeInTheDocument();
  expect(hypermeshFetch).not.toHaveBeenCalled();
});
