import { auth } from "@/auth";
import { withSessionCookiePolicy } from "@/lib/session-cookie-policy";
import { experimentIdentitySettings, identityOriginAllowed, identityPreflight, issueExperimentIdentity } from "@/lib/experiment-identity";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
let active = 0;
export function OPTIONS(request: Request) {
  try {
    const settings = experimentIdentitySettings(process.env);
    return settings ? identityPreflight(request, settings) : new Response(null, { status: 404 });
  } catch { return new Response(null, { status: 503 }); }
}
export const POST = withSessionCookiePolicy(async (request: NextRequest) => {
  try {
    const settings = experimentIdentitySettings(process.env);
    if (!settings) return new Response(null, { status: 404 });
    if (!identityOriginAllowed(request, settings)) return new Response(null, { status: 403 });
    if (active >= 8) return new Response(null, { status: 429 });
    active++;
    try {
      // Preserve Auth.js refresh cookies, including its existing per-request
      // read-only cookie policy. auth() without the wrapper would lose renewal.
      const handle = auth(verified => issueExperimentIdentity(verified, verified.auth, settings));
      const response = await (await handle)(request, { params: Promise.resolve({}) });
      if (!(response instanceof Response)) throw Error("Missing identity response");
      return response;
    } finally { active--; }
  } catch { return new Response(null, { status: 503, headers: { "Cache-Control": "private, no-store" } }); }
});
