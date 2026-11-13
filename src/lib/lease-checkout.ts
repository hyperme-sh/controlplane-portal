import type { components } from "@/lib/schema/spanopticon-api";

export const CHECKOUT_RETURN_PATH = "/dashboard/hypermesh/renter/checkout/return";
type OwnerLeaseCheckout = components["schemas"]["hypermesh__LeaseCheckout"];
export type LeasePayment = Pick<OwnerLeaseCheckout, "id" | "status"> & Partial<OwnerLeaseCheckout>;
export function checkoutStorageKey(tenant: string, organization: string, subject: string) {
  return `portal:lease-checkout:${JSON.stringify([tenant, organization, subject])}`;
}
export function stripeCheckoutUrl(raw: string | null | undefined): string {
  const url = new URL(raw ?? "");
  if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com" || url.port || url.username || url.password || url.hash) {
    throw new Error("The payment owner returned an unavailable checkout address.");
  }
  return url.href;
}
export function openLeaseCheckout(lease: LeasePayment, key: string, storage: Pick<Storage, "setItem">, navigate: (url: string) => void) {
  if (lease.payment_currency !== "usd" || lease.status !== "offered" || lease.payment_status !== "pending") throw new Error("This lease is not awaiting USD payment.");
  const url = stripeCheckoutUrl(lease.checkout_url);
  // A failed storage write must not strand a returning renter without a lease.
  storage.setItem(key, lease.id);
  navigate(url);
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
