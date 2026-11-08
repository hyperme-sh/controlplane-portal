import { auth } from "@/auth";
import { getUserServiceBaseUrl } from "@/lib/service-urls";

export const dynamic = "force-dynamic";

export async function GET() {
  const reply = (value: unknown, status = 200) =>
    Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
  if (process.env.NEXT_PUBLIC_TENANT_PICKER !== "true" || process.env.NEXT_PUBLIC_AUTH_SCOPES_REQUIRED !== "true")
    return reply([], 404);
  const session = await auth();
  if (!session?.accessToken || session.authError === "SignInRequired") return reply([], 401);
  try {
    const routes = JSON.parse(process.env.PORTAL_TENANT_ROUTES ?? "{}");
    const response = await fetch(getUserServiceBaseUrl() + "/api/v1/authority/contexts", {
      headers: { Authorization: `Bearer ${session.accessToken}` }, cache: "no-store", redirect: "error",
    });
    if (!response.ok) return reply([], response.status === 401 || response.status === 403 ? response.status : 503);
    const { tenants } = await response.json();
    if (!Array.isArray(tenants)) return reply([], 503);
    const options = [];
    for (const { id } of tenants) {
      if (typeof id !== "string" || !Object.hasOwn(routes, id)) continue;
      const { name, url } = routes[id];
      const login = new URL(url);
      if (typeof name !== "string" || !name.trim() || login.protocol !== "https:" ||
          login.username || login.password || login.href !== login.origin + "/login") return reply([], 503);
      options.push({ id, name, url: login.href });
    }
    return reply(options);
  } catch {
    return reply([], 503);
  }
}
