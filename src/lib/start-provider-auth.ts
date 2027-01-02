import { auth, signIn } from "@/auth";
import { hypermeshJoinTarget, loginHandoff } from "@/lib/auth-guard";
import { NextRequest, NextResponse } from "next/server";

// Use the same enrollment targets as the dashboard guard and fixed marketing links.
const enrollmentPaths = [
  "/dashboard/hypermesh/enroll?as=host",
  "/dashboard/hypermesh/enroll?as=renter",
  hypermeshJoinTarget("/dashboard/hypermesh"),
  hypermeshJoinTarget("/dashboard/hypermesh/host"),
  hypermeshJoinTarget("/dashboard/hypermesh/host/enroll"),
  hypermeshJoinTarget("/dashboard/hypermesh/renter/catalog"),
  hypermeshJoinTarget("/dashboard/hypermesh/renter/hardware"),
  hypermeshJoinTarget("/dashboard/hypermesh/renter/hosts"),
];

// Return a known path rather than copying cookie data into the retry page.
function enrollmentRetry(request: Request, url: URL): string | null {
  if (!(request instanceof NextRequest) || url.pathname !== "/login" ||
      url.searchParams.get("error") !== "OAuthCallbackError") return null;
  const prefix = url.protocol === "https:" ? "__Secure-" : "";
  const saved = request.cookies.get(`${prefix}authjs.callback-url`)?.value;
  return enrollmentPaths.find(path => saved === url.origin + path) ?? null;
}

export async function startProviderAuth(
  request: Request,
  authorizationParams?: Record<string, string>,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  const retryPath = url.pathname === "/signup" ? "/signup" : "/login";
  const session = await auth();
  const handoff = loginHandoff({
    isLoggedIn: Boolean(session?.accessToken && (!session.authError || session.authError === "RefreshUnavailable")),
    callbackUrl: url.searchParams.get("callbackUrl"),
    error: url.searchParams.get("error"),
  });
  if (handoff.kind === "callback") {
    return NextResponse.redirect(new URL(handoff.url, request.url));
  }
  if (handoff.kind === "failed") {
    // Keep the public choice so /signup resolves the broker again on retry.
    const provider = retryPath === "/signup" && authorizationParams?.kc_idp_hint
      ? url.searchParams.get("provider")
      : null;
    const target = url.searchParams.has("callbackUrl") ? handoff.url : enrollmentRetry(request, url) ?? handoff.url;
    return new Response(signInFailedHtml(target, retryPath, provider), {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
    });
  }
  if (authorizationParams) {
    await signIn("keycloak", { redirectTo: handoff.url }, authorizationParams);
    return;
  }
  await signIn("keycloak", { redirectTo: handoff.url });
}

function signInFailedHtml(callbackUrl: string, retryPath: "/login" | "/signup", provider: string | null): string {
  const choice = provider ? `&amp;provider=${encodeURIComponent(provider)}` : "";
  const retry = `${retryPath}?callbackUrl=${encodeURIComponent(callbackUrl)}${choice}`;
  return `<!doctype html>
<html lang="en">
  <body>
    <main>
      <p>Sign-in did not complete.</p>
      <p><a href="${retry}">Try again</a></p>
    </main>
  </body>
</html>`;
}
