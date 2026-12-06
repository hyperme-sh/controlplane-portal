export type PayoutReadiness = {
  mode: "live" | "test";
  identity: "verified" | "action_required";
  destination: "verified" | "action_required" | "pending_identity";
  schedules_confirmed: boolean | null;
  access_state: "inactive" | "active" | "paused";
  payout_controls_ready: boolean;
  location_verified: boolean;
  transfers_enabled: boolean;
  payouts_enabled: boolean;
};

const readinessPath = "native-readiness?summary=true";

export async function readPayoutReadiness(
  request: (path: typeof readinessPath) => Promise<unknown>,
  livemode: boolean,
): Promise<PayoutReadiness> {
  const value = await request(readinessPath) as PayoutReadiness;
  if (value?.mode !== (livemode ? "live" : "test")) {
    throw new Error("Payout readiness returned a different provider mode.");
  }
  return value;
}

export function payoutReadinessMessage(value: PayoutReadiness): string {
  if (value.access_state === "paused") return "Wait for account changes or payment reconciliation to finish.";
  if (value.access_state === "inactive") return "Activate secure payout setup.";
  if (value.identity !== "verified" || value.destination !== "verified") return "Complete Stripe identity and bank details.";
  if (value.location_verified !== true) return "Verify your payout address.";
  if (value.schedules_confirmed !== true) return "Payout scheduling needs support from Hypermesh.";
  if (value.transfers_enabled !== true) return "Hypermesh has paused transfers for this environment.";
  if (value.payout_controls_ready !== true) return "Current owner and bank checks could not be confirmed. Check payout readiness again.";
  if (value.payouts_enabled !== true) return "Hypermesh bank payouts are unavailable in this environment.";
  return value.mode === "live" ? "USD payout setup checks passed." : "USD payout setup checks passed in TEST.";
}
