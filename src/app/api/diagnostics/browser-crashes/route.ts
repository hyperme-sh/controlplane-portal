import { auth } from "@/auth";
import { browserCrashRequest } from "@/lib/browser-crash-server";
import { withSessionCookiePolicy } from "@/lib/session-cookie-policy";
import type { NextRequest } from "next/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const handle = auth(request => browserCrashRequest(request, request.auth));
export const POST = withSessionCookiePolicy(async (request: NextRequest) => {
  const response = await (await handle)(request, { params: Promise.resolve({}) });
  if (!(response instanceof Response)) throw Error("Missing crash response");
  return response;
});
