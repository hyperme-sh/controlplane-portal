/** Refresh this long before the access token's real expiry. Does not change the token lifetime. */
export const ACCESS_TOKEN_REFRESH_LEAD_MS = 60_000;

/** Milliseconds until the next refresh. Zero means the lead window is already open. */
export function nextAccessTokenRefreshDelay(
  expiresAt: number,
  now: number,
  leadMs = ACCESS_TOKEN_REFRESH_LEAD_MS,
): number {
  if (!Number.isFinite(expiresAt) || !Number.isFinite(now)) return 0;
  return Math.max(0, expiresAt - leadMs - now);
}

export function accessTokenExpiresAtFromToken(token: { accessTokenExpiresAt?: unknown }): number | undefined {
  return typeof token.accessTokenExpiresAt === "number" && Number.isFinite(token.accessTokenExpiresAt)
    ? token.accessTokenExpiresAt
    : undefined;
}
