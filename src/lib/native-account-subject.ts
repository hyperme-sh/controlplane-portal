import type { Account } from "next-auth";
import type { JWT } from "next-auth/jwt";

/** Auth.js's own user UUID is not an issuer subject. Only verified OIDC sign-in
 * supplies this binding; refresh preserves it and old cookies need sign-in. */
export function bindNativeAccountSubject(token: JWT, account: Account | null | undefined, profile: unknown): JWT {
  if (!account) return token;
  const sub = profile && typeof profile === "object" && "sub" in profile ? profile.sub : undefined;
  const valid = account.provider === "keycloak" && typeof sub === "string" && Boolean(sub.trim())
    && sub.length <= 512 && account.providerAccountId === sub && !sub.startsWith("apikey:");
  return { ...token, accountSubject: valid ? sub : undefined };
}

/** Keep a refreshed credential bound to the original verified native account.
 * The access token comes from the configured issuer's server-side token exchange;
 * this identity comparison supplements the API's independent JWT verification. */
export function enforceNativeAccountSubject(token: JWT): JWT {
  if (typeof token.accountSubject !== "string" || typeof token.accessToken !== "string") return token;
  try {
    const parts = token.accessToken.split(".");
    if (parts.length !== 3) throw new Error("Invalid native token");
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (claims.sub === token.accountSubject) return token;
  } catch { /* A conflicting or missing subject requires a fresh verified login. */ }
  return { ...token, accessToken: undefined, refreshToken: undefined, accessTokenExpiresAt: undefined, authError: "SignInRequired" };
}
