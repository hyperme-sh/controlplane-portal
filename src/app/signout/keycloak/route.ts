import { withNightlyRequest } from '@/lib/nightly-run';
import { NextResponse } from "next/server";
import { consumeKeycloakLogoutHint } from "@/lib/keycloak-logout-hint";
import { testTenantSwitchCookie, testTenantSwitchCookieOptions, testTenantSwitchSubject } from "@/lib/test-tenant-switch";

export const dynamic = "force-dynamic";

async function keycloakLogout(request: Request, fixture = false) {
  const issuer = process.env.AUTH_KEYCLOAK_ISSUER ?? "http://localhost:8081/realms/controlplane";
  const target = new URL(`${issuer.replace(/\/$/, "")}/protocol/openid-connect/logout`);
  target.searchParams.set("client_id", process.env.AUTH_KEYCLOAK_ID ?? "controlplane-frontend");
  const idTokenHint = await consumeKeycloakLogoutHint();
  if (idTokenHint) target.searchParams.set("id_token_hint", idTokenHint);
  // No caller-supplied return path. Keycloak validates this against the client allowlist.
  const signedOut = new URL("/signed-out", process.env.AUTH_URL ?? request.url);
  target.searchParams.set("post_logout_redirect_uri", signedOut.href);
  const response = NextResponse.redirect(fixture && !idTokenHint ? signedOut : target);
  if (fixture) response.cookies.set(testTenantSwitchCookie, "", { ...testTenantSwitchCookieOptions, maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

/** Browser navigation is necessary to clear the identity provider's SSO cookie. */
const nightlyLogout = withNightlyRequest((request: Request) => keycloakLogout(request));
export async function GET(request: Request) {
  return testTenantSwitchSubject(request) ? keycloakLogout(request, true) : nightlyLogout(request);
}
