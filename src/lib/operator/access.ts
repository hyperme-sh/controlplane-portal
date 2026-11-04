/** Console gate. Only the operator:console claim opens /operator. */

export const OPERATOR_CONSOLE = "operator:console";
export const OPERATOR_SUPPORT = "operator:support";
export const OPERATOR_PROGRAM = "operator:program";
export const OPERATOR_RESOLVE = "operator:resolve";

const NOT_A_CONSOLE_GRANT = new Set([
  "host:manage_tenants",
  "manage:tenant_settings",
  "full:access",
  "org:manage",
  "org:own",
  "operator:support",
  "operator:program",
  "operator:resolve",
  "admin",
  "host",
  "renter",
  "billing",
  "ir",
  "ir_export",
  "org_admin",
]);

export function consoleAllowed(
  permissions: readonly string[] | null | undefined,
  roles?: readonly string[] | null,
  groups?: readonly string[] | null
): boolean {
  void roles;
  void groups;
  void NOT_A_CONSOLE_GRANT;
  return (permissions ?? []).includes(OPERATOR_CONSOLE);
}

export function supportAllowed(permissions: readonly string[] | null | undefined): boolean {
  return (permissions ?? []).includes(OPERATOR_SUPPORT);
}

export function programAllowed(permissions: readonly string[] | null | undefined): boolean {
  return (permissions ?? []).includes(OPERATOR_PROGRAM);
}

export function resolveAllowed(permissions: readonly string[] | null | undefined): boolean {
  return (permissions ?? []).includes(OPERATOR_RESOLVE);
}

/** Display gate only. The API still rejects a token that lacks the claim. */
export function permissionsFromJwt(token: string | null | undefined): string[] {
  if (!token || token.split(".").length < 2) return [];
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
    const json = JSON.parse(atob(padded)) as { permissions?: unknown };
    if (!Array.isArray(json.permissions)) return [];
    return json.permissions.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}
