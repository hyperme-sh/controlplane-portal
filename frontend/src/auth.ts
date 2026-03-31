import NextAuth from "next-auth";
import Keycloak from "next-auth/providers/keycloak";

/**
 * Server-mediated OIDC via Keycloak (public client: empty client secret + PKCE).
 * Env: AUTH_SECRET, AUTH_KEYCLOAK_ISSUER, AUTH_KEYCLOAK_ID, optional AUTH_KEYCLOAK_SECRET.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  providers: [
    Keycloak({
      clientId: process.env.AUTH_KEYCLOAK_ID ?? "controlplane-frontend",
      clientSecret: process.env.AUTH_KEYCLOAK_SECRET ?? "",
      issuer:
        process.env.AUTH_KEYCLOAK_ISSUER ??
        "http://localhost:8081/realms/controlplane",
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      if (account?.access_token) {
        token.accessToken = account.access_token;
      }
      return token;
    },
    async session({ session, token }) {
      if (token.accessToken) {
        session.accessToken = token.accessToken as string;
      }
      return session;
    },
  },
});

declare module "next-auth" {
  interface Session {
    accessToken?: string;
  }
}
