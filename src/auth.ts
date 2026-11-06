import { bindNativeAccountSubject, enforceNativeAccountSubject } from "@/lib/native-account-subject";
import { accessTokenExpiresAtFromToken } from "@/lib/access-token-refresh";
import { maintainOidcToken } from "@/lib/oidc-token-lifecycle";
import NextAuth from "next-auth";
import Keycloak from "next-auth/providers/keycloak";

const keycloakIssuer =
  process.env.AUTH_KEYCLOAK_ISSUER ??
  "http://localhost:8081/realms/controlplane";

/**
 * Server-mediated OIDC via Keycloak (public client: empty client secret + PKCE).
 * Env: AUTH_SECRET, AUTH_KEYCLOAK_ISSUER, AUTH_KEYCLOAK_ID, optional AUTH_KEYCLOAK_SECRET.
 * The authorization URL is fixed so /login can redirect without a discovery fetch.
 * Token exchange still uses the issuer's well-known document.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  providers: [
    Keycloak({
      clientId: process.env.AUTH_KEYCLOAK_ID ?? "controlplane-frontend",
      clientSecret: process.env.AUTH_KEYCLOAK_SECRET ?? "",
      issuer: keycloakIssuer,
      authorization: `${keycloakIssuer.replace(/\/$/, "")}/protocol/openid-connect/auth`,
    }),
  ],
  callbacks: {
    async jwt({ token, account, profile }) {
      return enforceNativeAccountSubject(await maintainOidcToken(bindNativeAccountSubject(token, account, profile), account, {
        issuer: keycloakIssuer,
        clientId: process.env.AUTH_KEYCLOAK_ID ?? "controlplane-frontend",
        clientSecret: process.env.AUTH_KEYCLOAK_SECRET,
      }));
    },
    async session({ session, token }) {
      session.accountSubject = typeof token.accountSubject === "string" ? token.accountSubject : undefined;
      session.authError = token.authError === "SignInRequired" || token.authError === "RefreshUnavailable" ? token.authError : undefined;
      session.accessTokenExpiresAt = accessTokenExpiresAtFromToken({ accessTokenExpiresAt: token.accessTokenExpiresAt });
      session.accessTokenRefreshAt = typeof token.accessTokenRefreshAt === "number" && Number.isFinite(token.accessTokenRefreshAt) ? token.accessTokenRefreshAt : undefined;
      if (token.accessToken) {
        session.accessToken = token.accessToken as string;
      }
      else session.accessToken = undefined;
      return session;
    },
  },
});

declare module "next-auth" {
  interface Session {
    accessToken?: string;
    accessTokenExpiresAt?: number;
    accessTokenRefreshAt?: number;
    accountSubject?: string;
    authError?: "SignInRequired" | "RefreshUnavailable";
  }
}
