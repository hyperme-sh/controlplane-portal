import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { hypermeshFetch } from "@/lib/portal-fetch";
import { HostEnrollmentApprovals, hostSetupPath } from "./enrollment-approvals";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/use-query-enabled", () => ({ useEdgeQueryEnabled: () => true }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: "test-tenant" }) }));
vi.mock("@/lib/portal-fetch", async (original) => ({
  ...await original<typeof import("@/lib/portal-fetch")>(), hypermeshFetch: vi.fn(),
}));

const id = "f9fbdc96-2530-464b-9117-5fa906cfc93c";
const origin = "https://portal.test.example";
const approvalPath = `/dashboard/hypermesh/host/approve/${id}`;

it("opens only exact host setup and approval routes on this Portal", () => {
  expect(hostSetupPath(origin + approvalPath, origin)).toBe(approvalPath);
  expect(hostSetupPath(approvalPath.replace("/approve/", "/connect/"), origin)).toContain("/connect/");
  for (const bad of ["https://untrusted.example" + approvalPath, approvalPath + "?return=1",
    "/operator/benchmarks", approvalPath + "#other", "javascript:alert(1)"]) {
    expect(hostSetupPath(bad, origin)).toBeNull();
  }
});

it("links a pending native installation directly to its approval", async () => {
  vi.mocked(hypermeshFetch).mockResolvedValueOnce([{ request_id: id, host_name: "HALO395-1", state: "pending" }]);
  const client = new QueryClient();
  const view = render(<QueryClientProvider client={client}><HostEnrollmentApprovals canEnroll /></QueryClientProvider>);
  expect(await screen.findByRole("link", { name: "Review and approve HALO395-1" })).toHaveAttribute("href", approvalPath);
  expect(hypermeshFetch).toHaveBeenCalledWith("/api/v1/hypermesh/host-registrations");
  view.unmount();
  client.clear();
});
