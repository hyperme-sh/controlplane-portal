import { startProviderAuth } from "@/lib/start-provider-auth";

export const dynamic = "force-dynamic";

const OIDC_PROVIDERS = new Set(["microsoft", "github", "google"]);

/** Local accounts use prompt=create. An identity provider starts OIDC, then the portal form. */
export function GET(request: Request) {
  const provider = new URL(request.url).searchParams.get("provider");
  if (provider && OIDC_PROVIDERS.has(provider)) {
    return startProviderAuth(request, { kc_idp_hint: provider });
  }
  return startProviderAuth(request, { prompt: "create" });
}
