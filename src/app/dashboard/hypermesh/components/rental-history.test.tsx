import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { HypermeshLease } from "@/hooks/use-hypermesh";
import { RentalHistory } from "./rental-history";
import { RenterLeasesPage } from "../renter/leases/leases-page";
import { RenterReceiptsPage } from "../renter/receipts/receipts-page";

const state = vi.hoisted(() => ({
  id: "", error: false, allowed: true, switching: false,
  data: undefined as HypermeshLease[] | undefined, retry: vi.fn(), detail: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.id ? { lease: state.id } : {}) }));
vi.mock("@/hooks/use-portal-controls", () => ({ usePortalControls: () => ({ data: { can_see_leases: state.allowed }, isError: false }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: "tenant_session", switching: state.switching }) }));
vi.mock("@/hooks/use-hypermesh", () => ({ useHypermeshLeases: () => ({ data: state.data, isError: state.error, refetch: state.retry }) }));
vi.mock("./renter-panels", () => ({ ReceiptCard: ({ lease }: { lease: HypermeshLease }) => { state.detail(lease.id); return <p>Payment details for {lease.id}</p>; } }));
function rentals(): HypermeshLease[] {
  return Array.from({ length: 45 }, (_, i) => ({
    id: `rental-${String(i).padStart(2, "0")}`, catalog_id: `model-${i}`, class_id: "gpu", kind: "model",
    status: i % 2 ? "ended" : "active", gross_cents: 1200,
    created_at: new Date(Date.UTC(2026, 0, i + 1)).toISOString(), usage: { token_count: 0, loaded_hours: 0 },
  }));
}
beforeEach(() => {
  state.id = ""; state.error = false; state.allowed = true; state.switching = false;
  state.data = rentals(); state.retry.mockClear(); state.detail.mockClear();
});
afterEach(cleanup);

it("sorts newest first, bounds each page and finds completed rentals across pages", async () => {
  const user = userEvent.setup();
  render(<RentalHistory rows={state.data!} />);
  const list = screen.getByRole("list");
  expect(within(list).getAllByRole("listitem")).toHaveLength(20);
  expect(within(list).getAllByRole("link")[0]).toHaveTextContent("model-44 · rental-44");
  expect(screen.queryByText("model-0 · rental-00")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Next page" }));
  await user.click(screen.getByRole("button", { name: "Next page" }));
  expect(within(list).getAllByRole("listitem")).toHaveLength(5);
  expect(screen.getByRole("link", { name: "model-0 · rental-00" })).toHaveAttribute("href", "/dashboard/hypermesh/renter/leases/rental-00");
  await user.selectOptions(screen.getByLabelText("Status"), "ended");
  expect(screen.getByRole("status")).toHaveTextContent("Page 1 of 2");
  await user.type(screen.getByRole("searchbox"), "rental-01");
  expect(within(list).getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByText("2026-01-02 00:00:00 UTC")).toBeInTheDocument();
});

it("keeps payment detail reads off the list and opens only an owned selection", () => {
  const view = render(<RenterReceiptsPage />);
  expect(screen.getAllByRole("listitem")).toHaveLength(20);
  expect(state.detail).not.toHaveBeenCalled();
  expect(screen.getByRole("link", { name: "model-44 · rental-44" })).toHaveAttribute("href", "/dashboard/hypermesh/renter/receipts?lease=rental-44");
  state.id = "rental-01";
  view.rerender(<RenterReceiptsPage />);
  expect(state.detail).toHaveBeenCalledWith("rental-01");
  expect(screen.getByRole("link", { name: "All payments" })).toHaveAttribute("href", "/dashboard/hypermesh/renter/receipts");
  state.detail.mockClear(); state.id = "same-tenant-other-user";
  view.rerender(<RenterReceiptsPage />);
  expect(screen.getByText("Payment unavailable.")).toBeInTheDocument();
  expect(state.detail).not.toHaveBeenCalled();
});

it("hides cached rows on failed reads and retries without turning errors into empty history", async () => {
  state.error = true;
  const view = render(<RenterLeasesPage />);
  expect(screen.getByRole("alert")).toHaveTextContent("Rentals could not be loaded");
  expect(screen.queryByRole("list")).not.toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole("button", { name: "Retry rentals" }));
  expect(state.retry).toHaveBeenCalledOnce();
  state.error = false; state.data = [];
  view.rerender(<RenterLeasesPage />);
  expect(screen.getByText(/No leases/)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("hides selected private details while access changes or is denied", () => {
  state.id = "rental-01";
  state.switching = true;
  const view = render(<RenterReceiptsPage />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading access");
  expect(state.detail).not.toHaveBeenCalled();
  state.switching = false; state.allowed = false;
  view.rerender(<RenterReceiptsPage />);
  expect(screen.getByRole("alert")).toHaveTextContent("do not have access");
  expect(state.detail).not.toHaveBeenCalled();
});
