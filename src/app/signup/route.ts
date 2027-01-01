import { startProviderAuth } from "@/lib/start-provider-auth";

export const dynamic = "force-dynamic";

const OIDC_PROVIDER_HINTS = new Map([
  ["microsoft", "microsoft"],
  ["github", "github"],
  ["google", "google"],
]);

/** New accounts use an identity provider; existing local accounts may still sign in. */
export function GET(request: Request) {
  const provider = new URL(request.url).searchParams.get("provider") ?? "";
  const productionMicrosoft =
    provider === "microsoft" &&
    process.env.AUTH_URL === "https://portal.hyperme.sh" &&
    process.env.AUTH_KEYCLOAK_ISSUER === "https://auth.hyperme.sh/realms/controlplane";
  const hint = productionMicrosoft ? "microsoft-hyperme" : OIDC_PROVIDER_HINTS.get(provider);
  return startProviderAuth(request, hint ? { kc_idp_hint: hint } : undefined);
}
