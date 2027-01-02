/** GET /api/v1/hypermesh/host-org: the caller's own host organization. */
export type CallerHostOrg = {
  host_org_id: string | null;
  fleet_wide: boolean;
};

/**
 * Whether the caller may mint tokens for, retire, or otherwise change a host.
 * The tenant's host list includes other organizations' boxes.
 */
export function canManageHost(
  caller: CallerHostOrg | null | undefined,
  host: { host_org_id?: string | null }
): boolean {
  if (!caller) return false;
  if (caller.fleet_wide) return true;
  return Boolean(caller.host_org_id) && host.host_org_id === caller.host_org_id;
}
