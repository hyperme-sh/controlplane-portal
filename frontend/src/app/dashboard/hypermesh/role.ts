export type PortalRole = "renter" | "host" | "admin";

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
  if (Boolean(controls?.org_admin) || names.includes("admin")) {
    return "admin";
  }
  if (names.includes("renter") || Boolean(controls?.can_checkout)) {
    return "renter";
  }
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
