import type { NextRequest, NextFetchEvent } from "next/server";
import { withoutSessionCookies } from "@/lib/session-cookie-response";
import { hypermeshPortalDestination } from "@/lib/hypermesh-navigation";
import NextAuth, { type NextAuthRequest } from "next-auth";

// Middleware only verifies the Auth.js session cookie. Refresh happens in the
// Node session endpoint, so Edge and Node do not race to rotate the same token.
const { auth } = NextAuth({ trustHost: true, providers: [], callbacks:{
  // Bound credentials are validated by the Node session endpoint below.
  async jwt({token}) {return token.nightly_run===undefined?token:null;},
} });
import { loginCallbackUrl, shouldRedirectToLogin } from "@/lib/auth-guard";
import { NextResponse } from "next/server";

const guard: (request: NextAuthRequest, event: NextFetchEvent) => NextResponse = (req) => {
  const loggedIn = !!req.auth;
  const pathname = req.nextUrl.pathname;
  const destination = hypermeshPortalDestination(req.nextUrl.hostname, pathname, req.nextUrl.search);
  if (destination) return NextResponse.redirect(new URL(destination, req.url));
  const allowed = loggedIn;
  if (shouldRedirectToLogin(pathname, allowed)) {
    return NextResponse.redirect(
      new URL(loginCallbackUrl(pathname, req.nextUrl.search), req.url)
    );
  }
  return NextResponse.next();
};
const verifySession = auth(guard);

// Verification must not rotate/reissue an older cookie over a Node refresh.
export default async function middleware(request: NextRequest, event: NextFetchEvent) {
  if(process.env.PORTAL_NIGHTLY_RUN_CONFIG!==undefined){
    try {
      if(request.nextUrl.origin!=='https://portal.test.hyperme.sh')throw Error();
      // Fixed HTTPS destination; never forward cookies to a caller-selected host.
      const verified=await fetch('https://portal.test.hyperme.sh/api/auth/session',{
        headers:{Cookie:request.headers.get('cookie')??''},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),
      });
      if(!verified.ok)throw Error();
      const raw=await verified.text();if(raw.length>32768)throw Error();
      const session=JSON.parse(raw);
      if(!session?.accountSubject||session.authError||!session.nightly_run)throw Error();
      const destination=hypermeshPortalDestination(request.nextUrl.hostname,request.nextUrl.pathname,request.nextUrl.search);
      return destination?NextResponse.redirect(new URL(destination,request.url)):NextResponse.next();
    }catch{return new NextResponse(null,{status:409,headers:{'Cache-Control':'private, no-store'}});}
  }
  const response = await verifySession(request, event);
  return response ? withoutSessionCookies(response) : response;
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
