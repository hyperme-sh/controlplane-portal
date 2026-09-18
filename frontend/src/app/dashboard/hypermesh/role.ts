export type PortalRole = "renter" | "host" | "admin";

export type RoleSignals = {
  groups?: readonly string[] | null;
  can_checkout?: boolean;
  org_admin?: boolean;
};

function normalizedGroups(groups?: readonly string[] | null): string[] {
  return (groups ?? []).map((group) => group.trim().toLowerCase());
}

/** Seeded network admin. #89 admin-wins: org_admin or admin group. */
export function isAdminSession(controls?: RoleSignals | null): boolean {
  const names = normalizedGroups(controls?.groups);
  return Boolean(controls?.org_admin) || names.includes("admin");
}

/**
 * Renter nav. Admin never gets this, even with can_checkout.
 * Empty groups stay renter. Host-only stays host.
 */
export function holdsRenterNav(controls?: RoleSignals | null): boolean {
  if (controls == null) return false;
  if (isAdminSession(controls)) return false;
  const names = normalizedGroups(controls.groups);
  if (names.includes("renter") || Boolean(controls.can_checkout)) return true;
  return !names.includes("host");
}

/** Host nav. Admin never gets this, even with a host group. */
export function holdsHostNav(controls?: RoleSignals | null): boolean {
  if (isAdminSession(controls)) return false;
  return normalizedGroups(controls?.groups).includes("host");
}

/** #89 admin-wins. Dual non-admin reports renter as the single-role helper. */
export function sessionRoleFromControls(
  controls?: RoleSignals | null
): PortalRole {
  if (isAdminSession(controls)) return "admin";
  const names = normalizedGroups(controls?.groups);
  if (names.includes("renter") || Boolean(controls?.can_checkout)) {
    return "renter";
  }
  if (names.includes("host")) return "host";
  return "renter";
}

export function canStartRenterCheckout(
  controls?: RoleSignals | null
): boolean {
  return !isAdminSession(controls) && Boolean(controls?.can_checkout);
}

export function canUseHostSell(controls?: RoleSignals | null): boolean {
  return holdsHostNav(controls);
}
