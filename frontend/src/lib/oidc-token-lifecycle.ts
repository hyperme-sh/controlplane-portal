import type { Account } from "next-auth";
import type { JWT } from "next-auth/jwt";

type OidcToken = JWT & {
  accessToken?: string;
  refreshToken?: string;
  accessTokenExpiresAt?: number;
  authError?: "SignInRequired" | "RefreshUnavailable";
  retryAfter?: number;
};
type Config = { issuer: string; clientId: string; clientSecret?: string };
const pending = new Map<string, Promise<OidcToken>>();

/** Refresh credentials remain in Auth.js's encrypted server session cookie. */
export async function maintainOidcToken(token: OidcToken, account: Account | null | undefined, config: Config): Promise<OidcToken> {
  if (account?.access_token) {
    const expiresAt = account.expires_at ?? (
      typeof account.expires_in === "number" ? Date.now() / 1000 + account.expires_in : 0
    );
    token = { ...token, accessToken: account.access_token, refreshToken: account.refresh_token,
      accessTokenExpiresAt: expiresAt * 1000, authError: undefined, retryAfter: undefined };
  }
  if (token.accessToken && token.accessTokenExpiresAt && Date.now() < token.accessTokenExpiresAt - 60_000) return token;
  const failed = (): OidcToken => ({ ...token, accessToken: undefined, refreshToken: undefined,
    accessTokenExpiresAt: undefined, authError: "SignInRequired" });
  const usableAccessToken = () => token.accessTokenExpiresAt && Date.now() < token.accessTokenExpiresAt
    ? token.accessToken : undefined;
  const unavailable = (): OidcToken => ({ ...token, accessToken: usableAccessToken(),
    authError: "RefreshUnavailable", retryAfter: Date.now() + 30_000 });
  if (!token.refreshToken || token.authError === "SignInRequired") return failed();
  if (token.retryAfter && Date.now() < token.retryAfter) return { ...token, accessToken: usableAccessToken() };
  // Session polling and middleware can refresh the same cookie concurrently.
  const key = token.refreshToken;
  const existing = pending.get(key);
  if (existing) return existing;
  const refresh = (async () => {
    try {
      const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: key, client_id: config.clientId });
      if (config.clientSecret) body.set("client_secret", config.clientSecret);
      const response = await fetch(`${config.issuer.replace(/\/$/, "")}/protocol/openid-connect/token`, {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body, cache: "no-store", signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return response.status >= 500 || response.status === 429 ? unavailable() : failed();
      const result = await response.json();
      if (typeof result.access_token !== "string" || !result.access_token ||
          typeof result.expires_in !== "number" || !Number.isFinite(result.expires_in) || result.expires_in <= 0) return failed();
      return { ...token, accessToken: result.access_token,
        refreshToken: typeof result.refresh_token === "string" && result.refresh_token ? result.refresh_token : key,
        accessTokenExpiresAt: Date.now() + result.expires_in * 1000, authError: undefined, retryAfter: undefined };
    } catch { return unavailable(); }
  })();
  pending.set(key, refresh);
  try { return await refresh; } finally { pending.delete(key); }
}
