import {
  portalGrantsFromControls,
  showAiuditorNav,
  type RoleSignals,
} from "@/lib/portal-grants";

export {
  portalGrantsFromControls,
  showAiuditorNav,
  type PortalGrants,
  type RoleSignals,
} from "@/lib/portal-grants";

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
