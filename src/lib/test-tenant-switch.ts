import { matchesRequestOrigin } from "./experiment-origin";
import { hypermeshPortalDestination } from "./hypermesh-navigation";

export const testTenantSwitchCookie = "__Host-portal-test-tenant-switch";
export const testTenantSwitchCookieOptions = {
  secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 900,
} as const;
export const testTenantSwitchFlow = "test-tenant-switch";
const portalOrigin = new URL("https://portal.test.hyperme.sh");
const issuer = "https://auth.test.hyperme.sh/realms/controlplane";
const subjectId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const dashboardDestination = hypermeshPortalDestination(portalOrigin.hostname, "/dashboard");

export function testTenantSwitchDashboard(path: string): boolean {
  const normalized = path.replace(/\/$/, "");
  return normalized === "/dashboard" || normalized === dashboardDestination;
}

export function testTenantSwitchSubject(request: Request, start = false): string | undefined {
  const subject = process.env.PORTAL_TEST_TENANT_SWITCH_SUBJECT;
  if (!subject || !subjectId.test(subject) || process.env.PORTAL_NIGHTLY_RUN_CONFIG === undefined ||
      process.env.AUTH_URL !== portalOrigin.origin || process.env.AUTH_KEYCLOAK_ISSUER !== issuer ||
      !matchesRequestOrigin(request, portalOrigin) || request.headers.has("x-nightly-run-grant")) return;

  const cookies = (request.headers.get("cookie") ?? "").split(";").map(item => item.trim());
  if (cookies.some(item => item.startsWith("__Host-nightly-run-grant="))) return;
  if (!start) {
    const mode = cookies.filter(item => item.startsWith(testTenantSwitchCookie + "="));
    if (mode.length !== 1 || mode[0] !== testTenantSwitchCookie + "=1") return;
  }
  return subject;
}

export function testTenantSwitchSessionSubject(request: Request): string | undefined {
  const path = new URL(request.url).pathname;
  const read = request.method === "GET" && ["/api/auth/callback/keycloak", "/api/auth/session",
    "/api/auth/csrf", "/api/enterable-tenants"].includes(path);
  const write = request.method === "POST" && path === "/api/auth/signout";
  return read || write ? testTenantSwitchSubject(request) : undefined;
}

export function testTenantSwitchOrganizations(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(process.env.PORTAL_TEST_TENANT_SWITCH_ORGANIZATIONS ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const entries = Object.entries(value);
    if (entries.length === 2 && entries.every(([tenant, org]) =>
      subjectId.test(tenant) && typeof org === "string" && subjectId.test(org))) {
      return Object.fromEntries(entries);
    }
  } catch { /* Invalid configuration leaves the fixture without a scope target. */ }
  return {};
}
