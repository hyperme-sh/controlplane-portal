import { expectedTestTenantSwitchSubject, nightlyContext, nightlyProviderFetch, requireNightlyClaim, runtimeNightlyAuthority } from '@/lib/nightly-run';
import { bindNativeAccountSubject, enforceNativeAccountSubject } from "@/lib/native-account-subject";
import { accessTokenExpiresAtFromToken } from "@/lib/access-token-refresh";
import { maintainOidcToken } from "@/lib/oidc-token-lifecycle";
import NextAuth, { customFetch } from "next-auth";
import Keycloak from "next-auth/providers/keycloak";
import { rememberKeycloakLogoutHint } from "@/lib/keycloak-logout-hint";
import { testTenantSwitchOrganizations } from "@/lib/test-tenant-switch";

const keycloakIssuer =
  process.env.AUTH_KEYCLOAK_ISSUER ??
  "http://localhost:8081/realms/controlplane";
const keycloakSecret = process.env.AUTH_KEYCLOAK_SECRET ?? "";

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
      [customFetch]: nightlyProviderFetch,
      clientId: process.env.AUTH_KEYCLOAK_ID ?? "controlplane-frontend",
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
          (message.token?.accountSubject === fixtureSubject && message.token.nightly_run === undefined))) {
        await rememberKeycloakLogoutHint(message.token?.keycloakIdToken).catch(() => {});
      }
    },
  },
  callbacks: {
    async jwt({ token, account, profile }) {
      // The profile is supplied only after Auth.js validates the native OIDC exchange.
      const fixtureSubject = expectedTestTenantSwitchSubject();
      if (runtimeNightlyAuthority() && !nightlyContext() && !fixtureSubject) throw Error('nightly-run-refused');
      if (account) token = {
        ...token,
        nightly_run: profile?.nightly_run,
        keycloakIdToken: account.id_token,
      };
      const bound = bindNativeAccountSubject(token, account, profile);
      if (fixtureSubject && (bound.accountSubject !== fixtureSubject || bound.nightly_run !== undefined)) return null;
      await requireNightlyClaim(bound.nightly_run, typeof bound.accountSubject === 'string' ? bound.accountSubject : undefined);
      const renewed = enforceNativeAccountSubject(await maintainOidcToken(bound, account, {
        issuer: keycloakIssuer,
        clientId: process.env.AUTH_KEYCLOAK_ID ?? "controlplane-frontend",
        clientSecret: keycloakSecret,
      }));
      if (typeof renewed.accessToken === 'string') {
        // This token came from the authenticated issuer transport or the encrypted cookie.
        const claims=JSON.parse(Buffer.from(renewed.accessToken.split('.')[1],'base64url').toString('utf8'));
        await requireNightlyClaim(claims.nightly_run, typeof claims.sub==='string'?claims.sub:undefined);
      }
      return renewed;
    },
    async session({ session, token }) {
      session.nightly_run = token.nightly_run;
      session.accountSubject = typeof token.accountSubject === "string" ? token.accountSubject : undefined;
      const fixtureSubject = expectedTestTenantSwitchSubject();
      if (fixtureSubject && fixtureSubject === session.accountSubject) {
        session.testTenantSwitchOrganizations = testTenantSwitchOrganizations();
      }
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
    nightly_run?: unknown;
    accessToken?: string;
    accessTokenExpiresAt?: number;
    accessTokenRefreshAt?: number;
    accountSubject?: string;
    testTenantSwitchOrganizations?: Record<string, string>;
    authError?: "SignInRequired" | "RefreshUnavailable";
  }
}
