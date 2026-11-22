import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ShapeReview } from "./shape-review";

const fetcher = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ tenantId: "test-network" }));
vi.mock("@/lib/portal-fetch", () => ({ hypermeshFetch: fetcher, portalFetchStatus: (error: { status?: number }) => error.status }));
vi.mock("@/lib/edge-openapi", () => ({ getEdgeAuthSnapshot: () => auth }));
vi.mock("@/lib/tenant-context", () => ({ useTenant: () => ({ tenantId: "test-network" }) }));
vi.mock("@/hooks/use-query-enabled", () => ({ useEdgeQueryEnabled: () => true }));

const endpoint = "/api/v1/hypermesh/host-qualification/shapes";
const shape = {
  signature: `sha256:${"a".repeat(64)}`,
  name: "halo-shape",
  approved_at: null,
  hardware: { cpu: "Ryzen AI Max", gpus: ["Radeon"], memory_bytes: 128 * 2 ** 30 },
};

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><ShapeReview /></QueryClientProvider>);
  return userEvent.setup();
}

beforeEach(() => {
  auth.tenantId = "test-network";
  fetcher.mockReset().mockResolvedValue({ shapes: [shape] });
});
afterEach(cleanup);

it("approves only the selected signature and shows the authoritative result", async () => {
  const approved = { ...shape, approved_at: "2026-11-21T06:00:00Z" };
  fetcher.mockResolvedValueOnce({ shapes: [shape] }).mockResolvedValueOnce(approved)
    .mockResolvedValueOnce({ shapes: [approved] });
  const user = show();
  await user.click(await screen.findByRole("button", { name: "Approve shape halo-shape" }));
  expect(await screen.findByText("Approved")).toBeVisible();
  expect(fetcher).toHaveBeenCalledWith(`${endpoint}/${encodeURIComponent(shape.signature)}/approval`, { method: "PUT" });
});

it("does not submit an approval after the selected network changes", async () => {
  const user = show();
  const button = await screen.findByRole("button", { name: "Approve shape halo-shape" });
  auth.tenantId = "other-network";
  await user.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Reconnect to the selected network");
  expect(fetcher).toHaveBeenCalledTimes(1);
});


it("reports when an acknowledged approval is missing on the selected network", async () => {
  fetcher.mockResolvedValueOnce({ shapes: [shape] }).mockResolvedValueOnce({
    ...shape, approved_at: "2026-11-21T06:00:00Z",
  });
  const user = show();
  await user.click(await screen.findByRole("button", { name: "Approve shape halo-shape" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("did not report the approval");
  expect(screen.queryByText("Approved")).not.toBeInTheDocument();
});

it("explains a network-admin scope rejection without changing approval state", async () => {
  fetcher.mockResolvedValueOnce({ shapes: [shape] }).mockRejectedValueOnce({ status: 403 });
  const user = show();
  await user.click(await screen.findByRole("button", { name: "Approve shape halo-shape" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("requires network administration access");
  expect(screen.queryByText("Approved")).not.toBeInTheDocument();
});
