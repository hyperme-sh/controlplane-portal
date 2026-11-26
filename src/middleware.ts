import {matchesRequestOrigin} from '@/lib/experiment-origin';
import type { NextRequest, NextFetchEvent } from "next/server";
import { withoutSessionCookies } from "@/lib/session-cookie-response";
import { hypermeshPortalDestination } from "@/lib/hypermesh-navigation";
import { testTenantSwitchDashboard, testTenantSwitchSubject } from "@/lib/test-tenant-switch";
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
      if(!matchesRequestOrigin(request,new URL('https://portal.test.hyperme.sh')))throw Error();
      // Fixed HTTPS destination; never forward cookies to a caller-selected host.
      const verified=await fetch('https://portal.test.hyperme.sh/api/internal/nightly-session',{
        headers:{Cookie:request.headers.get('cookie')??''},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),
      });
      if(!verified.ok)throw Error();
      const reader=verified.body?.getReader();if(!reader)throw Error();
      const parts:Uint8Array[]=[];let size=0;
      try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>32768)throw Error();parts.push(part.value);}}
      finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
      const data=new Uint8Array(size);let offset=0;for(const part of parts){data.set(part,offset);offset+=part.length;}
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(data);
      const session=JSON.parse(raw);
      const fixtureSubject = testTenantSwitchDashboard(request.nextUrl.pathname) ? testTenantSwitchSubject(request) : undefined;
      if (!session?.accountSubject || session.authError ||
          (fixtureSubject ? session.accountSubject !== fixtureSubject || session.nightly_run !== undefined : !session.nightly_run)) {
        throw Error();
      }
      const destination=hypermeshPortalDestination(request.nextUrl.hostname,request.nextUrl.pathname,request.nextUrl.search);
      return destination?NextResponse.redirect(new URL(destination,request.url)):NextResponse.next();
    }catch{return new NextResponse(null,{status:409,headers:{'Cache-Control':'private, no-store'}});}
  }
  const response = await verifySession(request, event);
  return response ? withoutSessionCookies(response) : response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/operator/:path*"],
};
