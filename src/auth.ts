import { expectedTestTenantSwitchSubject } from "@/lib/test-tenant-switch";
import { bindNativeAccountSubject, enforceNativeAccountSubject } from "@/lib/native-account-subject";
import { accessTokenExpiresAtFromToken } from "@/lib/access-token-refresh";
import { maintainOidcToken } from "@/lib/oidc-token-lifecycle";
import { portalSecret } from "@/lib/portal-secret";
import NextAuth from "next-auth";
import Keycloak from "next-auth/providers/keycloak";
import { rememberKeycloakLogoutHint } from "@/lib/keycloak-logout-hint";

/**
 * Server-mediated OIDC via Keycloak (public client: empty client secret + PKCE).
 * The deployment mounts the signing key and optional confidential-client credential.
 * The authorization URL is fixed so /login can redirect without a discovery fetch.
 * Token exchange still uses the issuer's well-known document.
 */
export const { handlers, auth, signIn, signOut } = NextAuth((request) => {
  // Read Worker bindings together when Auth.js configures this request.
  const keycloakIssuer = process.env.AUTH_KEYCLOAK_ISSUER ?? "http://localhost:8081/realms/controlplane";
  const clientId = process.env.AUTH_KEYCLOAK_ID ?? "controlplane-frontend";
  const keycloakSecret = portalSecret("portal_keycloak") ?? "";
  return {
    secret: portalSecret("portal_auth"),
    trustHost: true,
    // Auth.js sends OAuthCallbackError to its signIn page, with only the error code.
    ...(request?.nextUrl?.pathname === "/api/auth/callback/keycloak"
      ? { pages: { signIn: "/login" } }
      : {}),
    providers: [
      Keycloak({
        clientId,
        clientSecret: keycloakSecret,
        client: { token_endpoint_auth_method: keycloakSecret ? "client_secret_basic" : "none" },
        issuer: keycloakIssuer,
        authorization: `${keycloakIssuer.replace(/\/$/, "")}/protocol/openid-connect/auth`,
      }),
    ],
    events: {
      async signOut(message) {
        // Auth.js calls this after validating the sign-out request and clearing
        // its session cookie. Keep the provider hint out of the client session.
        const fixtureSubject = expectedTestTenantSwitchSubject();
        if ("token" in message && (!fixtureSubject ||
            (message.token?.accountSubject === fixtureSubject))) {
          await rememberKeycloakLogoutHint(message.token?.keycloakIdToken).catch(() => {});
        }
      },
    },
    callbacks: {
      async jwt({ token, account, profile }) {
        // The profile is supplied only after Auth.js validates the native OIDC exchange.
        const fixtureSubject = expectedTestTenantSwitchSubject();
        if (account) token = {
          ...token,
          keycloakIdToken: account.id_token,
        };
        const bound = bindNativeAccountSubject(token, account, profile);
        if (fixtureSubject && bound.accountSubject !== fixtureSubject) return null;
        const renewed = enforceNativeAccountSubject(await maintainOidcToken(bound, account, {
          issuer: keycloakIssuer,
          clientId,
          clientSecret: keycloakSecret,
        }));
        return renewed;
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
  };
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
