import { auth, signIn } from "@/auth";
import { loginHandoff } from "@/lib/auth-guard";
import { NextRequest, NextResponse } from "next/server";

// Recover only the two public enrollment links. Never copy an arbitrary
// callback cookie into the retry page or redirect a signed-in session with it.
function enrollmentRetry(request: Request, url: URL): string | null {
  if (!(request instanceof NextRequest) || url.pathname !== "/login" ||
      url.searchParams.get("error") !== "OAuthCallbackError") return null;
  const prefix = url.protocol === "https:" ? "__Secure-" : "";
  const saved = request.cookies.get(`${prefix}authjs.callback-url`)?.value;
  for (const role of ["host", "renter"]) {
    const path = `/dashboard/hypermesh/enroll?as=${role}`;
    if (saved === url.origin + path) return path;
  }
  return null;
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
