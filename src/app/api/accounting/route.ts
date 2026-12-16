import { auth } from "@/auth";
import { accountingRead } from "@/lib/accounting-server";
import { withSessionCookiePolicy } from "@/lib/session-cookie-policy";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
const read = auth(request => accountingRead(request, request.auth));
export const POST = withSessionCookiePolicy(async (request: NextRequest) => {
  const response = await (await read)(request, {params: Promise.resolve({})});
  if (!(response instanceof Response)) throw new Error("Missing accounting response");
  return response;
});
