/** Process readiness only; does not depend on a user session or the IdP. */
export function GET() {
  return Response.json({ status: "ok", revision: process.env.NEXT_PUBLIC_PORTAL_BUILD_REVISION }, { headers: { "Cache-Control": "no-store" } });
}
