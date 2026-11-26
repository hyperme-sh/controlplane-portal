import { withSessionCookiePolicy } from "@/lib/session-cookie-policy";
import { handlers } from "@/auth";

/** Auth.js catch-all. Keycloak provider callback is /api/auth/callback/keycloak. */
export const dynamic = "force-dynamic";
export const GET = withSessionCookiePolicy(handlers.GET, { allowTestTenantSwitch: true });
export const POST = withSessionCookiePolicy(handlers.POST, { allowTestTenantSwitch: true });
