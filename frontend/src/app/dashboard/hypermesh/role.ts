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
