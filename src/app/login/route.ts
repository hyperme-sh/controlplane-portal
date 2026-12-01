import { startProviderAuth } from "@/lib/start-provider-auth";
import { signIn } from "@/auth";
import { NextResponse } from "next/server";
import {
  testTenantSwitchCookie, testTenantSwitchCookieOptions, testTenantSwitchFlow, testTenantSwitchSubject,
} from "@/lib/test-tenant-switch";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("flow") === testTenantSwitchFlow) {
    if (!testTenantSwitchSubject(request, true)) return new Response(null, { status: 404 });
    const target = await signIn("keycloak", { redirect: false, redirectTo: "/dashboard" }, { prompt: "login" });
    if (typeof target !== "string") return new Response(null, { status: 409 });
    const response = NextResponse.redirect(target);
    // Selects the fixture sign-in path. Auth.js still validates and binds the OIDC identity.
    response.cookies.set(testTenantSwitchCookie, "1", testTenantSwitchCookieOptions);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  return startProviderAuth(request);
}
