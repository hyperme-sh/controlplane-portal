import { startProviderAuth } from "@/lib/start-provider-auth";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("provider") === "startup-nightly") {
    if (url.origin !== "https://portal.test.hyperme.sh" ||
        process.env.AUTH_KEYCLOAK_ISSUER !== "https://auth.test.hyperme.sh/realms/controlplane") {
      return new Response(null, { status: 404 });
    }
    return startProviderAuth(request, { kc_idp_hint: "startup-nightly", prompt: "login" });
  }
  return startProviderAuth(request);
}
