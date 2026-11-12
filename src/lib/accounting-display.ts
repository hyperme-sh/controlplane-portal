import type { AccountingBalance } from "./accounting-contract";

/** Render lease hours without losing a millisecond or rounding large balances. */
export function displayQuota(quantity: AccountingBalance["available"]): string {
  if (quantity.unit !== "milliseconds") return quantity.amount;
  const amount=BigInt(quantity.amount), hour=BigInt(3600000);
  const hours=amount/hour, remainder=amount%hour;
  return remainder === BigInt(0) ? `${hours} h` : `${hours} h ${remainder} ms`;
}
