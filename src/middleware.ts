import { hypermeshPortalDestination } from "@/lib/hypermesh-navigation";
import NextAuth from "next-auth";

// Middleware only verifies the Auth.js session cookie. Refresh happens in the
// Node session endpoint, so Edge and Node do not race to rotate the same token.
const { auth } = NextAuth({ trustHost: true, providers: [] });
import { loginCallbackUrl, shouldRedirectToLogin } from "@/lib/auth-guard";
import { NextResponse } from "next/server";

export default auth((req) => {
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
});

export const config = {
  matcher: ["/dashboard/:path*"],
};
