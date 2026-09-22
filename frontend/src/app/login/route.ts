import { auth, signIn } from "@/auth";
import { loginHandoff } from "@/lib/auth-guard";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const handoff = loginHandoff({
    isLoggedIn: Boolean(await auth()),
    callbackUrl: url.searchParams.get("callbackUrl"),
    error: url.searchParams.get("error"),
  });
  if (handoff.kind === "callback") {
    return NextResponse.redirect(new URL(handoff.url, request.url));
  }
  if (handoff.kind === "failed") {
    return new Response(signInFailedHtml(handoff.url), {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
  await signIn("keycloak", { redirectTo: handoff.url });
}

function signInFailedHtml(callbackUrl: string): string {
  const retry = `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`;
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
