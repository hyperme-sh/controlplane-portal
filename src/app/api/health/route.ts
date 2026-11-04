/** Process readiness only; does not depend on a user session or the IdP. */
export function GET() {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
