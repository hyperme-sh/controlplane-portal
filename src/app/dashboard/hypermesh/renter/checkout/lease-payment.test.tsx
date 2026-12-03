import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LeasePaymentPanel } from "./lease-payment";

const mocks = vi.hoisted(() => {
  const state = {
    row: { id: "lease", status: "offered", payment_status: "pending", payment_currency: "usd", billing_record_id: "billing" },
    mutate: vi.fn(),
    refresh: vi.fn(),
    confirm: vi.fn(),
    token: "token",
  };
  const element = {
    mount: vi.fn(),
    on: vi.fn((_event, callback) => callback({complete: true})),
    destroy: vi.fn(),
  };
  return { state, element, create: vi.fn(() => element) };
});

vi.mock("@stripe/stripe-js/pure", () => ({
  loadStripe: vi.fn(async () => ({
    elements: () => ({create: mocks.create}),
    confirmCardPayment: mocks.state.confirm,
  })),
}));
vi.mock("@/hooks/use-lease-checkout", () => ({
  useLeaseCheckout: () => ({
    enabled: true,
    scope: {tenantId: "tenant", organizationId: "organization", subject: "renter"},
    status: {data: mocks.state.row, refetch: vi.fn()},
    pay: {mutateAsync: mocks.state.mutate, reset: vi.fn()},
    refreshPayment: mocks.state.refresh,
    currentAuthorization: () => ({accessToken: mocks.state.token}),
  }),
}));

const address = {line1: "100 Main St", line2: "", city: "Seattle", state: "WA", postal_code: "98101", country: "US"};
const quote = {
  billing_record_id: "billing", status: "pending", currency: "usd",
  payment_intent_id: "pi_fixture", client_secret: "pi_fixture_secret_unit", publishable_key: "pk_test_unit",
  amount_cents: 114, tax_cents: 8, platform_fee_cents: 87, total_cents: 209,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.row.payment_status = "pending";
  mocks.state.token = "token";
  mocks.state.mutate.mockResolvedValue(quote);
  mocks.state.confirm.mockResolvedValue({paymentIntent: {status: "requires_capture"}});
});
afterEach(cleanup);

async function reviewPayment() {
  fireEvent.change(screen.getByLabelText("Address"), {target: {value: address.line1}});
  fireEvent.change(screen.getByLabelText("City"), {target: {value: address.city}});
  fireEvent.change(screen.getByLabelText("State (two letters)"), {target: {value: "wa"}});
  fireEvent.change(screen.getByLabelText("ZIP code"), {target: {value: address.postal_code}});
  fireEvent.click(screen.getByRole("button", {name: "Review payment"}));
  const submit = await screen.findByRole("button", {name: "Pay USD 2.09"});
  await waitFor(() => expect(submit).toBeEnabled());
  return submit;
}

it("reviews the quote and forwards the same billing address to Stripe before waiting on the owner", async () => {
  const view = render(<LeasePaymentPanel leaseId="lease" />);
  fireEvent.click(await reviewPayment());
  expect(mocks.state.mutate).toHaveBeenCalledWith(address);
  expect(mocks.state.confirm).toHaveBeenCalledWith(quote.client_secret, {
    payment_method: {card: mocks.element, billing_details: {address}},
  });
  expect(await screen.findByText("Waiting for Payment to confirm the charge.")).toBeTruthy();
  expect(screen.queryByText("Paid")).toBeNull();
  expect(mocks.state.refresh).toHaveBeenCalledOnce();
  mocks.state.row.payment_status = "paid";
  view.rerender(<LeasePaymentPanel leaseId="lease" />);
  expect(screen.getByText("Paid")).toBeTruthy();
});

it("supports retry after interrupted card authentication", async () => {
  mocks.state.confirm.mockResolvedValueOnce({error: {message: "Authentication interrupted"}});
  render(<LeasePaymentPanel leaseId="lease" />);
  const submit = await reviewPayment();
  fireEvent.click(submit);
  expect(await screen.findByRole("alert")).toHaveTextContent("Authentication interrupted");
  fireEvent.click(submit);
  await waitFor(() => expect(mocks.state.confirm).toHaveBeenCalledTimes(2));
});

it("destroys card entry on cancel without confirming a charge", async () => {
  render(<LeasePaymentPanel leaseId="lease" />);
  await reviewPayment();
  fireEvent.click(screen.getByRole("button", {name: "Cancel card entry"}));
  expect(screen.getByRole("button", {name: "Review payment"})).toBeTruthy();
  expect(mocks.element.destroy).toHaveBeenCalledOnce();
  expect(mocks.state.confirm).not.toHaveBeenCalled();
});
