import { publicSetting } from "@/lib/public-runtime-config";

/** Local compose default; matches `auth.ts` and `docs/oidc-console.md`. */
export const DEFAULT_KEYCLOAK_ISSUER =
  "http://localhost:8081/realms/controlplane";

export type KeycloakAccountUrls = {
  account: string;
  mfa: string;
};

/**
 * Browser Keycloak issuer for account-console links.
 * Prefer `NEXT_PUBLIC_KEYCLOAK_ISSUER`; fall back to the compose default.
 */
export function keycloakIssuerFromEnv(
  raw: string | undefined = publicSetting("NEXT_PUBLIC_KEYCLOAK_ISSUER")
): string {
  const trimmed = (raw ?? "").trim().replace(/\/$/, "");
  return trimmed || DEFAULT_KEYCLOAK_ISSUER;
}

/** Account Console + signing-in (OTP / WebAuthn) URLs for a realm issuer. */
export function keycloakAccountUrls(issuer: string): KeycloakAccountUrls | null {
  const base = issuer.trim().replace(/\/$/, "");
  if (!base) return null;
  const account = `${base}/account`;
  return {
    account,
    mfa: `${account}/#/account-security/signing-in`,
  };
}
