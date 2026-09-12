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

export function catalogPriceId(entry: {
  price_id?: string | null;
  stripe_price_id?: string | null;
}): string | undefined {
  const raw = entry.price_id ?? entry.stripe_price_id;
  if (!raw || !String(raw).trim()) return undefined;
  return String(raw).trim();
}
