import { auth } from "@/auth";
import { shouldRedirectToLogin } from "@/lib/auth-guard";
import { NextResponse } from "next/server";

export default auth((req) => {
  const loggedIn = !!req.auth;
  const transport = req.cookies.get("panopticon_transport")?.value;
  const apiKeyTransport = transport === "api_key";
  const m2mTransport = transport === "client_credentials";
  const pathname = req.nextUrl.pathname;
  const allowed = loggedIn || apiKeyTransport || m2mTransport;
  if (shouldRedirectToLogin(pathname, allowed)) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
});

export const config = {
  matcher: ["/dashboard/:path*"],
};
