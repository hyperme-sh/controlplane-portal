import { auth } from "@/auth";
import { serviceNames } from "@/lib/service-connectivity";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(process.env.AUTH_URL || request.url).origin)
    return new Response(null, { status: 403 });
  if (!(await auth())?.user) return new Response(null, { status: 401 });
  const event = await request.json().catch(() => null);
  if (!event || !serviceNames.includes(event.service) ||
      !["missing-address", "no-response", "responded"].includes(event.outcome) ||
      (event.outcome === "responded"
        ? !Number.isInteger(event.status) || event.status < 100 || event.status > 599
        : event.status !== undefined)) return new Response(null, { status: 400 });
  console.info(JSON.stringify({ event: "portal.service-connectivity", source: "browser",
    service: event.service, outcome: event.outcome, status: event.status }));
  return new Response(null, { status: 204 });
}
