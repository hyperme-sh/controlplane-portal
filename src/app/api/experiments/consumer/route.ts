import { matchesBrowserOrigin } from "@/lib/experiment-origin";
import { auth } from "@/auth";
import { createPortalExperimentConsumer } from "@/lib/experiment-consumer";
import { withSessionCookiePolicy } from "@/lib/session-cookie-policy";
import type { NextRequest } from "next/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
let consumer: ReturnType<typeof createPortalExperimentConsumer> | undefined;
const handle = auth(request => {
  try {
    consumer ??= createPortalExperimentConsumer(process.env);
    return consumer.handle(request, request.auth);
  } catch { return Response.json({ enabled: false, error: "Experiments unavailable" }, { status: 503, headers: { "Cache-Control": "private, no-store" } }); }
});
export const POST = withSessionCookiePolicy(async (request: NextRequest) => {
  const origin = process.env.PORTAL_EXPERIMENT_ORIGIN;
  if (!origin || !matchesBrowserOrigin(request, new URL(origin))) return new Response(null, { status: 403 });
  const response = await (await handle)(request, { params: Promise.resolve({}) });
  if (!(response instanceof Response)) throw Error("Missing experiment response");
  return response;
});
