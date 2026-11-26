import { startProviderAuth } from "@/lib/start-provider-auth";
import { signIn } from "@/auth";
import { NextResponse } from "next/server";
import { testTenantSwitchCookie, testTenantSwitchFlow, testTenantSwitchSubject } from "@/lib/test-tenant-switch";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("flow") === testTenantSwitchFlow) {
    if (!testTenantSwitchSubject(request, true)) return new Response(null, { status: 404 });
    const target = await signIn("keycloak", { redirect: false, redirectTo: "/dashboard" }, { prompt: "login" });
    if (typeof target !== "string") return new Response(null, { status: 409 });
    const response = NextResponse.redirect(target);
    // Selects the fixture sign-in path. Auth.js still validates and binds the OIDC identity.
    response.cookies.set(testTenantSwitchCookie, "1", {
      secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 900,
    });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  if (url.searchParams.get("provider") === "startup-nightly") {
    if (url.origin !== "https://portal.test.hyperme.sh" ||
        process.env.AUTH_KEYCLOAK_ISSUER !== "https://auth.test.hyperme.sh/realms/controlplane") {
      return new Response(null, { status: 404 });
    }
    return startProviderAuth(request, { kc_idp_hint: "startup-nightly", prompt: "login" });
  }
  return startProviderAuth(request);
}
