import { portalSecret } from "@/lib/portal-secret";
import type { NextRequest, NextFetchEvent } from "next/server";
import { withoutSessionCookies } from "@/lib/session-cookie-response";
import { hypermeshPortalDestination } from "@/lib/hypermesh-navigation";
import NextAuth, { type NextAuthRequest } from "next-auth";

import { loginCallbackUrl, shouldRedirectToLogin } from "@/lib/auth-guard";
import { NextResponse } from "next/server";

// Middleware only verifies the Auth.js session cookie. Refresh happens in the
// Node session endpoint, so Edge and Node do not race to rotate the same token.
const { auth } = NextAuth(() => ({ trustHost: true, secret: portalSecret("portal_auth"), providers: [] }));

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
export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  const response = await (await verifySession)(request, event);
  return response ? withoutSessionCookies(response) : response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/operator/:path*"],
};
