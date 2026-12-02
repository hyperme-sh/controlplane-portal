import type { components } from "@/lib/schema/spanopticon-api";

type OwnerLeaseCheckout = components["schemas"]["hypermesh__LeaseCheckout"];
export type LeasePayment = Pick<OwnerLeaseCheckout, "id" | "status"> & Partial<Omit<OwnerLeaseCheckout, "checkout_url">>;

export type CardBillingAddress = {
  line1: string;
  line2: string;
  city: string;
  state: string;
  postal_code: string;
  country: "US";
};

export type CardPayment = {
  billing_record_id: string;
  status: string;
  currency: string;
  amount_cents: number;
  payment_intent_id?: string;
  tax_cents?: number;
  total_cents?: number;
  platform_fee_cents?: number;
  client_secret?: string;
  publishable_key?: string;
};

export function leaseAcceptsCard(lease?: LeasePayment): lease is LeasePayment & { billing_record_id: string } {
  return Boolean(lease?.billing_record_id && lease.payment_currency === "usd"
    && lease.status === "offered" && lease.payment_status === "pending");
}

export function paymentLabel(row: LeasePayment): string {
  if (row.status === "refunded" || row.payment_status === "refunded") return "Refunded";
  if (row.payment_status === "expired") return "Expired";
  if (["failed", "quarantined", "cancelled"].includes(row.payment_status ?? "") || row.status === "failed") return "Failed";
  if (row.payment_status === "paid" || ["paid", "starting", "active", "ended"].includes(row.status)) return "Paid";
  return "Pending";
}
export function paymentPollDelay(attempt: number, row?: LeasePayment): number | false {
  if (attempt >= 8 || (row && paymentLabel(row) !== "Pending")) return false;
  return Math.min(1000 * 2 ** attempt, 15000);
}
