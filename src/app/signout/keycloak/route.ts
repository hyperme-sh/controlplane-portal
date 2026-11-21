import { withNightlyRequest } from '@/lib/nightly-run';
import { NextResponse } from "next/server";
import { consumeKeycloakLogoutHint } from "@/lib/keycloak-logout-hint";

export const dynamic = "force-dynamic";

/** Browser navigation is necessary to clear the identity provider's SSO cookie. */
export const GET=withNightlyRequest(async(request: Request)=>{
  const issuer = process.env.AUTH_KEYCLOAK_ISSUER ?? "http://localhost:8081/realms/controlplane";
  const target = new URL(`${issuer.replace(/\/$/, "")}/protocol/openid-connect/logout`);
  target.searchParams.set("client_id", process.env.AUTH_KEYCLOAK_ID ?? "controlplane-frontend");
  const idTokenHint = await consumeKeycloakLogoutHint();
  if (idTokenHint) target.searchParams.set("id_token_hint", idTokenHint);
  // No caller-supplied return path. Keycloak validates this against the client allowlist.
  target.searchParams.set("post_logout_redirect_uri", new URL("/signed-out", process.env.AUTH_URL ?? request.url).href);
  const response = NextResponse.redirect(target);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
});
