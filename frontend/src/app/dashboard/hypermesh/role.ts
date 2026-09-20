export type RoleSignals = {
  groups?: readonly string[] | null;
  can_checkout?: boolean;
  can_see_host_status?: boolean;
  org_admin?: boolean;
  can_use_ir_door?: boolean;
  can_export_ir_receipts?: boolean;
};

export type PortalGrants = {
  renter: boolean;
  host: boolean;
  admin: boolean;
};

function normalizedGroups(groups?: readonly string[] | null): string[] {
  return (groups ?? []).map((group) => group.trim().toLowerCase());
}

export function portalGrantsFromControls(
  controls?: RoleSignals | null
): PortalGrants {
  const names = normalizedGroups(controls?.groups);
  return {
    admin: Boolean(controls?.org_admin) || names.includes("admin"),
    renter: names.includes("renter") || Boolean(controls?.can_checkout),
    host: names.includes("host"),
  };
}

export function canStartRenterCheckout(
  controls?: RoleSignals | null
): boolean {
  if (portalGrantsFromControls(controls).admin) return false;
  return Boolean(controls?.can_checkout);
}

export const CHECKOUT_NEEDS_RENTER_GRANT_COPY =
  "Checkout needs a renter group grant.";

export const CHECKOUT_ADMIN_HOLD_COPY =
  "Admin sessions cannot start checkout.";

export function checkoutHoldCopy(
  controls?: RoleSignals | null
): string | null {
  if (canStartRenterCheckout(controls)) return null;
  if (portalGrantsFromControls(controls).admin) {
    return CHECKOUT_ADMIN_HOLD_COPY;
  }
  return CHECKOUT_NEEDS_RENTER_GRANT_COPY;
}

export function canUseHostSell(controls?: RoleSignals | null): boolean {
  const grants = portalGrantsFromControls(controls);
  return !grants.admin && grants.host;
}

export function showRenterNav(controls?: RoleSignals | null): boolean {
  const grants = portalGrantsFromControls(controls);
  if (grants.admin) return false;
  return grants.renter || !grants.host;
}

export function showHostNav(controls?: RoleSignals | null): boolean {
  return canUseHostSell(controls);
}

export function showAiuditorNav(controls?: RoleSignals | null): boolean {
  return Boolean(
    portalGrantsFromControls(controls).admin ||
      controls?.can_use_ir_door ||
      controls?.can_export_ir_receipts
  );
}

export function stackedGrantLabels(controls?: RoleSignals | null): string[] {
  const grants = portalGrantsFromControls(controls);
  const labels: string[] = [];
  if (grants.admin) {
    labels.push("Admin");
  } else {
    if (grants.renter || !grants.host) labels.push("Renter");
    if (grants.host) labels.push("Host");
  }
  if (showAiuditorNav(controls)) labels.push("AIuditor");
  return labels;
}
