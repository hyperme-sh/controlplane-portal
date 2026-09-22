import { auth } from "@/auth";
import { loginCallbackUrl, shouldRedirectToLogin } from "@/lib/auth-guard";
import { NextResponse } from "next/server";

export default auth((req) => {
  const loggedIn = !!req.auth;
  const pathname = req.nextUrl.pathname;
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
