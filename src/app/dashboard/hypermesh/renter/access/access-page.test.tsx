import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RenterAccessPage } from "./access-page";

const state = vi.hoisted(() => ({
  id: "", error: false, data: undefined as undefined | { id: string; status: string; catalog_id: string }[], retry: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.id ? { lease: state.id } : {}) }));
vi.mock("@/hooks/use-portal-controls", () => ({ usePortalControls: () => ({ data: { can_see_leases: true }, isError: false }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: "tenant_session", switching: false }) }));
vi.mock("@/hooks/use-hypermesh", () => ({ useHypermeshLeases: () => ({ data: state.data, isError: state.error, refetch: state.retry }) }));
vi.mock("@/app/dashboard/hypermesh/brand-axes", () => ({ CopyId: () => null }));
beforeEach(() => {
  state.id = ""; state.error = false; state.retry.mockClear();
  state.data = [{ id: "first", status: "active", catalog_id: "model-one" }, { id: "second", status: "active", catalog_id: "model-two" }];
});
afterEach(cleanup);

it("requires a choice for multiple rentals and builds examples only for that choice", () => {
  const view = render(<RenterAccessPage />);
  expect(screen.getByText(/Choose a rental/)).toBeInTheDocument();
  expect(document.querySelectorAll("pre")).toHaveLength(0);
  expect(screen.getByRole("link", { name: "model-two · second" })).toHaveAttribute("href", "/dashboard/hypermesh/renter/access?lease=second");
  state.id = "second";
  view.rerender(<RenterAccessPage />);
  const samples = [...document.querySelectorAll("pre")].map(node => node.textContent).join("\n");
  expect(samples).toContain("model-two");
  expect(samples).not.toContain("model-one");
  expect(screen.getByRole("link", { name: "Keys" })).toHaveAttribute("href", "/dashboard/hypermesh/renter/keys?lease=second");
});

it.each(["ended", "failed", "preparing"])("does not fall back to another model for a %s rental", status => {
  state.id = "second"; state.data![1].status = status;
  render(<RenterAccessPage />);
  expect(screen.getByRole("link", { name: "View rental status" })).toHaveAttribute("href", "/dashboard/hypermesh/renter/leases/second");
  expect(document.querySelectorAll("pre")).toHaveLength(0);
});

it("does not expose or replace an unauthorized deep link", () => {
  state.id = "foreign";
  render(<RenterAccessPage />);
  expect(screen.getByText("Rental unavailable.")).toBeInTheDocument();
  expect(screen.queryByText(/model-one/)).not.toBeInTheDocument();
  expect(document.querySelectorAll("pre")).toHaveLength(0);
});

it("distinguishes a failed read from an empty inventory and retries only the read", async () => {
  state.error = true;
  const view = render(<RenterAccessPage />);
  expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded");
  expect(document.querySelectorAll("pre")).toHaveLength(0);
  await userEvent.setup().click(screen.getByRole("button", { name: "Retry rentals" }));
  expect(state.retry).toHaveBeenCalledOnce();
  state.error = false; state.data = [];
  view.rerender(<RenterAccessPage />);
  expect(screen.getByText(/No active rentals/)).toBeInTheDocument();
  expect(document.querySelectorAll("pre")).toHaveLength(0);
});
