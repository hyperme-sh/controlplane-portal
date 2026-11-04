/** Format catalog / lease money from API integer cents. Never invent a price. */

export function formatUsdFromCents(
  cents: number | null | undefined
): string | null {
  if (cents == null || !Number.isFinite(cents)) return null;
  const sign = cents < 0 ? "-" : "";
  const dollars = Math.abs(cents) / 100;
  const body = Number.isInteger(dollars) ? String(dollars) : dollars.toFixed(2);
  return `${sign}$${body}`;
}

export function formatPerHourFromCents(
  cents: number | null | undefined
): string | null {
  const usd = formatUsdFromCents(cents);
  return usd ? `${usd}/hr` : null;
}

export function formatPer1kFromCents(
  cents: number | null | undefined
): string | null {
  const usd = formatUsdFromCents(cents);
  return usd ? `${usd}/1k tokens` : null;
}

export function catalogHourCents(entry: {
  loaded_hour_min_cents?: number | null;
  hourly_rate_cents?: number | null;
}): number | null {
  if (entry.loaded_hour_min_cents != null) return entry.loaded_hour_min_cents;
  if (entry.hourly_rate_cents != null) return entry.hourly_rate_cents;
  return null;
}

/** USDC has 6 decimals; format integer atoms as a USDC amount. */
export function formatUsdcFromAtoms(
  atoms: number | null | undefined
): string | null {
  if (atoms == null || !Number.isFinite(atoms)) return null;
  const sign = atoms < 0 ? "-" : "";
  const whole = Math.abs(atoms) / 1_000_000;
  return `${sign}${whole.toFixed(2)} USDC`;
}
