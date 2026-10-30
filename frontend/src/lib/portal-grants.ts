/**
 * Portal grants derived from portal controls. Shared by every product so a
 * product never imports another product's role rules.
 */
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

export function showAiuditorNav(controls?: RoleSignals | null): boolean {
  return Boolean(
    portalGrantsFromControls(controls).admin ||
      controls?.can_use_ir_door ||
      controls?.can_export_ir_receipts
  );
}
