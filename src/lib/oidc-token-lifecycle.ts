import { nightlyProviderFetch } from './nightly-run';
import { markSessionCookieReadOnly } from "./session-cookie-policy";
import type { Account } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { ACCESS_TOKEN_REFRESH_LEAD_MS } from "./access-token-refresh";

export type OidcToken = JWT & {
  accessToken?: string;
  refreshToken?: string;
  accessTokenExpiresAt?: number;
  accessTokenRefreshAt?: number;
  authError?: "SignInRequired" | "RefreshUnavailable";
  retryAfter?: number;
};
type Config = { issuer: string; clientId: string; clientSecret?: string };
const pending = new Map<string, Promise<OidcToken>>();
/** Replay only non-renewable access state; stale cookies never acquire successor credentials. */
const rotated = new Map<string, { token: OidcToken; until: number; timer: ReturnType<typeof setTimeout> }>();
const rotationWindowMs = 60_000;

export function resetOidcTokenLifecycleForTests(): void {
  pending.clear();
  for (const entry of rotated.values()) clearTimeout(entry.timer);
  rotated.clear();
}

function replayRotation(refreshToken: string, presentedAccessToken: string | undefined): OidcToken | undefined {
  const saved = rotated.get(refreshToken);
  if (!saved) return undefined;
  if (Date.now() >= Math.min(saved.until, saved.token.accessTokenExpiresAt ?? 0)) {
    clearTimeout(saved.timer);
    rotated.delete(refreshToken);
    return undefined;
  }
  // Only a stale cookie may replay; the current generation must renew normally.
  if (saved.token.accessToken === presentedAccessToken) return undefined;
  markSessionCookieReadOnly();
  return saved.token;
}

/** Refresh credentials remain in Auth.js's encrypted server session cookie. */
export async function maintainOidcToken(token: OidcToken, account: Account | null | undefined, config: Config): Promise<OidcToken> {
  if (account?.access_token) {
    const expiresAt = account.expires_at ?? (
      typeof account.expires_in === "number" ? Date.now() / 1000 + account.expires_in : 0
    );
    token = { ...token, accessToken: account.access_token, refreshToken: account.refresh_token,
      accessTokenExpiresAt: expiresAt * 1000,
      accessTokenRefreshAt: expiresAt * 1000 - Math.min(ACCESS_TOKEN_REFRESH_LEAD_MS, Math.max(0, expiresAt * 1000 - Date.now()) / 5), authError: undefined, retryAfter: undefined };
  }
  if (token.accessToken && token.accessTokenExpiresAt && Date.now() < (token.accessTokenRefreshAt ?? token.accessTokenExpiresAt - ACCESS_TOKEN_REFRESH_LEAD_MS)) return token;
  const failed = (): OidcToken => ({ ...token, accessToken: undefined, refreshToken: undefined,
    accessTokenExpiresAt: undefined, accessTokenRefreshAt: undefined, authError: "SignInRequired" });
  const usableAccessToken = () => token.accessTokenExpiresAt && Date.now() < token.accessTokenExpiresAt
    ? token.accessToken : undefined;
  const unavailable = (): OidcToken => ({ ...token, accessToken: usableAccessToken(),
    authError: "RefreshUnavailable", retryAfter: Date.now() + 30_000 });
  if (!token.refreshToken || token.authError === "SignInRequired") return failed();
  if (token.retryAfter && Date.now() < token.retryAfter) return { ...token, accessToken: usableAccessToken() };
  // Session polling and middleware can refresh the same cookie concurrently.
  const key = token.refreshToken;
  const existing = pending.get(key);
  if (existing) {
    const result = await existing;
    if (result.refreshToken !== key) markSessionCookieReadOnly();
    return { ...result, refreshToken: result.refreshToken === key ? key : undefined };
  }
  const replay = replayRotation(key, token.accessToken);
  if (replay) return replay;
  const refresh = (async () => {
    try {
      const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: key, client_id: config.clientId });
      if (config.clientSecret) body.set("client_secret", config.clientSecret);
      const response = await nightlyProviderFetch(`${config.issuer.replace(/\/$/, "")}/protocol/openid-connect/token`, {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body, cache: "no-store", signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        if (response.status >= 500 || response.status === 429) return unavailable();
        const recovered = replayRotation(key, token.accessToken);
        return recovered ?? failed();
      }
      const result = await response.json();
      if (typeof result.access_token !== "string" || !result.access_token ||
          typeof result.expires_in !== "number" || !Number.isFinite(result.expires_in) || result.expires_in <= 0) return failed();
      const renewed: OidcToken = { ...token, accessToken: result.access_token,
        refreshToken: typeof result.refresh_token === "string" && result.refresh_token ? result.refresh_token : key,
        accessTokenExpiresAt: Date.now() + result.expires_in * 1000,
        accessTokenRefreshAt: Date.now() + result.expires_in * 1000 - Math.min(ACCESS_TOKEN_REFRESH_LEAD_MS, result.expires_in * 200), authError: undefined, retryAfter: undefined };
      // Actively release old credentials even when the old cookie never returns.
      const previous = rotated.get(key);
      if (previous) clearTimeout(previous.timer);
      const timer = setTimeout(() => rotated.delete(key), rotationWindowMs);
      timer.unref?.();
      rotated.set(key, { token: { ...renewed, refreshToken: undefined }, until: Date.now() + rotationWindowMs, timer });
      while (rotated.size > 1024) {
        const oldest = rotated.keys().next().value!;
        clearTimeout(rotated.get(oldest)!.timer);
        rotated.delete(oldest);
      }
      return renewed;
    } catch { return unavailable(); }
  })();
  pending.set(key, refresh);
  try { return await refresh; } finally { pending.delete(key); }
}
