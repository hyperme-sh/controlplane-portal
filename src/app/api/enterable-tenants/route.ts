import { serviceFetch } from "@/lib/service-connectivity";
import { auth } from "@/auth";
import { getUserServiceBaseUrl } from "@/lib/service-urls";

import { publicSetting } from "@/lib/public-runtime-config";
import { withSessionCookiePolicy } from "@/lib/session-cookie-policy";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

type Destination = { id: string; name: string } & ({ url: string } | { switchScope: true });

const reply = (value: unknown, status = 200) =>
    Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

const discover = auth(async request => {
  const session = request.auth;
  if (!session?.accessToken || session.authError === "SignInRequired") return reply([], 401);
  try {
    const routes = JSON.parse(process.env.PORTAL_TENANT_ROUTES ?? "{}");
    const response = await serviceFetch("user", getUserServiceBaseUrl() + "/api/v1/authority/contexts", {
      headers: { Authorization: `Bearer ${session.accessToken}` }, cache: "no-store", redirect: "error",
    });
    if (!response.ok) return reply([], response.status === 401 || response.status === 403 ? response.status : 503);
    const { tenants } = await response.json();
    if (!Array.isArray(tenants)) return reply([], 503);
    const options: Destination[] = [];
    for (const { id } of tenants) {
      if (typeof id !== "string" || !Object.hasOwn(routes, id)) continue;
      const { name, url, switchScope } = routes[id];
      if (typeof name !== "string" || !name.trim()) return reply([], 503);
      if (switchScope === true && url === undefined) {
        options.push({ id, name, switchScope: true });
        continue;
      }
      if (switchScope !== undefined || typeof url !== "string") return reply([], 503);
      const login = new URL(url);
      if (login.protocol !== "https:" || login.username || login.password ||
          login.href !== login.origin + "/login") return reply([], 503);
      options.push({ id, name, url: login.href });
    }
    return reply(options);
  } catch {
    return reply([], 503);
  }
});

export const GET = withSessionCookiePolicy(async (request: NextRequest) => {
  if (publicSetting("NEXT_PUBLIC_TENANT_PICKER") !== "true" || publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") !== "true")
    return reply([], 404);
  const response = await (await discover)(request, {params: Promise.resolve({})});
  if (!(response instanceof Response)) throw new Error("Missing authenticated discovery response");
  return response;
}, { allowTestTenantSwitch: true });
