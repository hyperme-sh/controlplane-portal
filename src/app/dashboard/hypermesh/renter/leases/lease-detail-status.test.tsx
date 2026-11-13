import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RenterLeaseDetailPage } from "./lease-detail-page";
import { PortalFetchError } from "@/lib/portal-fetch";

const state = vi.hoisted(() => ({ status: "preparing", error: undefined as unknown, ids: [] as string[] }));
vi.mock("../checkout/lease-payment", () => ({ LeasePaymentPanel: ({ leaseId }: { leaseId: string }) => <section aria-label="Payment projection">{leaseId}</section> }));
vi.mock("@/hooks/use-hypermesh", () => ({
  useHypermeshLease: (id: string) => {
    state.ids.push(id);
    return { data: { id, status: state.status, catalog_id: "starting-model", gross_cents: 0 }, isError: Boolean(state.error), error: state.error };
  },
  useHypermeshLeaseAudit: () => ({ data: [] }),
  useRenewLease: () => ({}), useCompleteLease: () => ({}),
}));
vi.mock("@/app/dashboard/hypermesh/brand-axes", () => ({ CopyId: () => null }));
vi.mock("@/app/dashboard/hypermesh/components/renter-panels", () => ({ LeaseBillingFields: () => null, PAY_MOTION_COPY: "" }));
beforeEach(() => { state.status = "preparing"; state.error = undefined; state.ids = []; });
afterEach(cleanup);

it("loads the requested preparing rental and offers its instructions only when active", () => {
  const view = render(<RenterLeaseDetailPage leaseId="second-rental" />);
  expect(state.ids).toEqual(["second-rental"]);
  expect(screen.getByText("Status: preparing")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Use this rental" })).not.toBeInTheDocument();
  state.status = "active";
  view.rerender(<RenterLeaseDetailPage leaseId="second-rental" />);
  expect(screen.getByRole("link", { name: "Use this rental" })).toHaveAttribute("href", "/dashboard/hypermesh/renter/access?lease=second-rental");
});

it("keeps failed startup visible without inventing progress or connection readiness", () => {
  state.status = "failed";
  render(<RenterLeaseDetailPage leaseId="second-rental" />);
  expect(screen.getByText("Status: failed")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Use this rental" })).not.toBeInTheDocument();
});

it.each([403, 404])("hides stale private data after owner denial %s", status => {
  state.error = new PortalFetchError("Unavailable", status);
  render(<RenterLeaseDetailPage leaseId="second-rental" />);
  expect(screen.getByRole("alert")).toHaveTextContent("Rental unavailable.");
  expect(screen.queryByText("starting-model")).not.toBeInTheDocument();
  expect(screen.queryByText("No audit events.")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Payment projection" })).not.toBeInTheDocument();
});


it("loads the payment projection when lease detail omits currency", () => {
  state.status = "offered";
  render(<RenterLeaseDetailPage leaseId="pending-usd-lease" />);
  expect(screen.getByRole("region", { name: "Payment projection" })).toHaveTextContent("pending-usd-lease");
});
