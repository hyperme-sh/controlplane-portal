import { auth } from "@/auth";
import { withSessionCookiePolicy } from "@/lib/session-cookie-policy";
import { supportRequestHandler } from "@/lib/support-server";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const handle = auth(request => supportRequestHandler(request, request.auth));

export const POST = withSessionCookiePolicy(async (request: NextRequest) => {
  const response = await (await handle)(request, { params: Promise.resolve({}) });
  if (!(response instanceof Response)) throw new Error("Missing authenticated support response");
  return response;
});
