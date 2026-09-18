export type PortalRole = "renter" | "host" | "admin";

export const LAST_ROLE_KEY = "hypermesh-last-role";

export type RoleSignals = {
  groups?: readonly string[] | null;
  can_checkout?: boolean;
  org_admin?: boolean;
};

function normalizedGroups(groups?: readonly string[] | null): string[] {
  return (groups ?? []).map((group) => group.trim().toLowerCase());
}

export function sessionRoleFromControls(
  controls?: RoleSignals | null
): PortalRole {
  const names = normalizedGroups(controls?.groups);
  const renterAccount = names.includes("renter");
  const adminAccount =
    Boolean(controls?.org_admin) || names.includes("admin");

  // Control plane grants org_admin can_checkout. That flag is a renter
  // signal only when this is not the admin account.
  if (renterAccount || (Boolean(controls?.can_checkout) && !adminAccount)) {
    return "renter";
  }
  if (adminAccount) return "admin";
  if (names.includes("host")) return "host";
  return "renter";
}

export function canStartRenterCheckout(
  role: PortalRole,
  canCheckout?: boolean
): boolean {
  return role === "renter" && Boolean(canCheckout);
}

export function canUseHostSell(role: PortalRole): boolean {
  return role === "host";
}

export function readLastRole(): PortalRole | null {
  if (typeof window === "undefined") return null;
  const value = localStorage.getItem(LAST_ROLE_KEY);
  return value === "renter" || value === "host" || value === "admin"
    ? value
    : null;
}

export function writeLastRole(role: PortalRole): void {
  localStorage.setItem(LAST_ROLE_KEY, role);
}

export function defaultRoleFromInvite(
  groups: string[] | undefined,
  _stored: PortalRole | null = null
): PortalRole {
  return sessionRoleFromControls({ groups });
}

export function roleFromPath(pathname: string): PortalRole | null {
  if (pathname.includes("/dashboard/hypermesh/host")) return "host";
  if (pathname.includes("/dashboard/hypermesh/renter")) return "renter";
  return null;
}
