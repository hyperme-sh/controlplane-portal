import { startProviderAuth } from "@/lib/start-provider-auth";

export const dynamic = "force-dynamic";

const OIDC_PROVIDERS = new Set(["microsoft", "github", "google"]);

/** New accounts use an identity provider; existing local accounts may still sign in. */
export function GET(request: Request) {
  const provider = new URL(request.url).searchParams.get("provider");
  if (provider && OIDC_PROVIDERS.has(provider)) {
    return startProviderAuth(request, { kc_idp_hint: provider });
  }
  return startProviderAuth(request);
}
