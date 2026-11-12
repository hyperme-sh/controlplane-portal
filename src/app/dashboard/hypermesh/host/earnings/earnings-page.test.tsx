import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PayoutDue } from "@/hooks/use-hypermesh";
import { HostEarningsPage } from "./earnings-page";

const state = vi.hoisted(() => ({
  id: "", error: false, allowed: true, switching: false, retry: vi.fn(),
  data: undefined as { items: PayoutDue[]; endpointMissing: boolean } | undefined,
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.id ? { lease: state.id } : {}) }));
vi.mock("@/hooks/use-portal-controls", () => ({ usePortalControls: () => ({ data: { groups: ["host"], can_see_host_status: state.allowed }, isError: false }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: "tenant_session", switching: state.switching }) }));
vi.mock("@/hooks/use-hypermesh", () => ({ useHypermeshPayouts: () => ({ data: state.data, isError: state.error, refetch: state.retry }) }));
beforeEach(() => {
  state.id = ""; state.error = false; state.allowed = true; state.switching = false;
  state.data = undefined; state.retry.mockClear();
});
afterEach(cleanup);

it("separates loading, failed reads with retry and successful empty results", async () => {
  const view = render(<HostEarningsPage />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading earnings");
  expect(screen.queryByText(/Pending net/)).not.toBeInTheDocument();
  state.error = true;
  view.rerender(<HostEarningsPage />);
  expect(screen.getByRole("alert")).toHaveTextContent("Earnings are unavailable");
  await userEvent.setup().click(screen.getByRole("button", { name: "Retry earnings" }));
  expect(state.retry).toHaveBeenCalledOnce();
  state.error = false; state.data = { items: [], endpointMissing: false };
  view.rerender(<HostEarningsPage />);
  expect(screen.getByText("No earnings yet.")).toBeInTheDocument();
});

it("withholds incomplete pending totals and preserves known settled amounts", () => {
  state.data = { endpointMissing: false, items: [
    { lease_id: "known", kind: "model", gross_cents: 1000, net_cents: 900, status: "pending" },
    { lease_id: "unknown", kind: "model", gross_cents: 2000, net_cents: null, status: "pending" },
    { lease_id: "settled", kind: "model", gross_cents: 3000, net_cents: 2700, status: "settled" },
  ] };
  render(<HostEarningsPage />);
  expect(screen.getByText(/Pending net/)).toHaveTextContent("Incomplete");
  expect(screen.getByText(/Settled net/)).toHaveTextContent("$27");
  expect(screen.queryByText(/8%/)).not.toBeInTheDocument();
  expect(screen.getByText("Unknown")).toBeInTheDocument();
});

it("opens details only from the authorized host payout list", () => {
  state.data = { endpointMissing: false, items: [
    { lease_id: "host-rental", kind: "model", gross_cents: 1000, net_cents: 850, take_bps: 1200, stripe_cut_cents: 30, platform_take_cents: 120 },
  ] };
  const view = render(<HostEarningsPage />);
  expect(screen.getByRole("link", { name: "host-rental" })).toHaveAttribute("href", "/dashboard/hypermesh/host/earnings?lease=host-rental");
  state.id = "host-rental";
  view.rerender(<HostEarningsPage />);
  expect(screen.getByText("Platform rate: 12%")).toBeInTheDocument();
  expect(screen.getByText(/Processing fee/)).toHaveTextContent("$0.30");
  expect(screen.getByRole("link", { name: "All earnings" })).toHaveAttribute("href", "/dashboard/hypermesh/host/earnings");
  state.id = "other-host-rental";
  view.rerender(<HostEarningsPage />);
  expect(screen.getByText("Payout unavailable.")).toBeInTheDocument();
  expect(screen.queryByText(/Host net/)).not.toBeInTheDocument();
});

it("hides cached financial amounts when access changes or the service fails", () => {
  state.data = { endpointMissing: false, items: [{ lease_id: "private-host-rental", kind: "model", gross_cents: 1000, net_cents: 900 }] };
  state.switching = true;
  const view = render(<HostEarningsPage />);
  expect(screen.queryByText("private-host-rental")).not.toBeInTheDocument();
  state.switching = false; state.error = true;
  view.rerender(<HostEarningsPage />);
  expect(screen.queryByText("private-host-rental")).not.toBeInTheDocument();
  state.error = false; state.allowed = false;
  view.rerender(<HostEarningsPage />);
  expect(screen.getByRole("alert")).toHaveTextContent("do not have access");
  expect(screen.queryByText("private-host-rental")).not.toBeInTheDocument();
});
