import { expect, it } from "vitest";
import { leaseAcceptsCard, paymentLabel, paymentPollDelay, type LeasePayment } from "./lease-checkout";

const row = { id: "lease", status: "offered", payment_status: "pending", payment_currency: "usd",
  billing_record_id: "billing" } as LeasePayment;

it("only accepts a pending USD offer with an owner billing ID", () => {
  expect(leaseAcceptsCard(row)).toBe(true);
  expect(leaseAcceptsCard({...row, billing_record_id: undefined})).toBe(false);
  expect(leaseAcceptsCard({...row, payment_status: "paid"})).toBe(false);
  expect(leaseAcceptsCard({...row, payment_currency: "usdc"})).toBe(false);
});

it("uses the lease owner's states and bounds pending polling", () => {
  expect(paymentLabel(row)).toBe("Pending");
  expect(paymentLabel({...row, payment_status: "paid"})).toBe("Paid");
  expect(paymentLabel({...row, payment_status: "expired"})).toBe("Expired");
  expect(paymentLabel({...row, payment_status: "refunded"})).toBe("Refunded");
  expect(paymentPollDelay(4, row)).toBe(15000);
  expect(paymentPollDelay(8, row)).toBe(false);
  expect(paymentPollDelay(0, {...row, payment_status: "paid"})).toBe(false);
});
