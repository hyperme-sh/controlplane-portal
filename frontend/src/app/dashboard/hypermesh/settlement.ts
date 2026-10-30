import type { PayoutDue } from "@/hooks/use-hypermesh";

export function payoutForLease(
  payouts: readonly PayoutDue[] | null | undefined,
  leaseId: string | null | undefined
): PayoutDue | undefined {
  if (!payouts || !leaseId) return undefined;
  return payouts.find((row) => row.lease_id === leaseId);
}

/**
 * Bind allocation only to payout fields the portal already reads.
 * Leave off when net_cents / net_usdc_atoms are missing.
 */
export function payoutAllocation(payout: PayoutDue | null | undefined): {
  net_cents: number | null;
  net_usdc_atoms: number | null;
  status: string | undefined;
} | null {
  if (!payout) return null;
  if (payout.net_cents == null && payout.net_usdc_atoms == null) return null;
  return {
    net_cents: payout.net_cents ?? null,
    net_usdc_atoms: payout.net_usdc_atoms ?? null,
    status: payout.status,
  };
}
