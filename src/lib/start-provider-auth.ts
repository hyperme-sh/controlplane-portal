import { nightlyContext, runtimeNightlyAuthority } from './nightly-run';
import { auth, signIn } from "@/auth";
import { loginHandoff } from "@/lib/auth-guard";
import { NextResponse } from "next/server";

async function nativeStartProviderAuth(
  request: Request,
  authorizationParams?: Record<string, string>,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  const retryPath = url.pathname === "/signup" ? "/signup" : "/login";
  const session = await auth();
  const handoff = loginHandoff({
    isLoggedIn: Boolean(session && (!session.authError || (session.authError === "RefreshUnavailable" && session.accessToken))),
    callbackUrl: url.searchParams.get("callbackUrl"),
    error: url.searchParams.get("error"),
  });
  if (handoff.kind === "callback") {
    return NextResponse.redirect(new URL(handoff.url, request.url));
  }
  if (handoff.kind === "failed") {
    return new Response(signInFailedHtml(handoff.url, retryPath), {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
  if(nightlyContext()) {
    const target=await signIn('keycloak',{redirect:false,redirectTo:handoff.url},authorizationParams);
    if(typeof target!=='string')throw Error('nightly-run-refused');
    return NextResponse.redirect(target);
  }
  if (authorizationParams) {
    await signIn("keycloak", { redirectTo: handoff.url }, authorizationParams);
    return;
  }
  await signIn("keycloak", { redirectTo: handoff.url });
}

function signInFailedHtml(callbackUrl: string, retryPath: "/login" | "/signup"): string {
  const retry = `${retryPath}?callbackUrl=${encodeURIComponent(callbackUrl)}`;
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

export async function startProviderAuth(request:Request,authorizationParams?:Record<string,string>):Promise<Response|undefined>{
  const authority=runtimeNightlyAuthority();
  if(!authority)return nativeStartProviderAuth(request,authorizationParams);
  return authority.request(request,async()=>{
    const response=await nativeStartProviderAuth(request,authorizationParams);
    if(!response)throw Error('nightly-run-refused');return response;
  });
}
