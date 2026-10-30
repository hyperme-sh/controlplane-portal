/**
 * Host organization id from enrollment grant. Needed for POST /devices.
 * Not the tenant id. Not printed on Get started.
 */
export const HOST_ORG_STORAGE_KEY = "hypermesh.host_org_id";

export function persistHostOrgId(id: string | null | undefined): void {
  if (typeof window === "undefined") return;
  const value = id?.trim();
  if (!value) return;
  window.sessionStorage.setItem(HOST_ORG_STORAGE_KEY, value);
}

export function readHostOrgId(): string | null {
  if (typeof window === "undefined") return null;
  const value = window.sessionStorage.getItem(HOST_ORG_STORAGE_KEY)?.trim();
  return value || null;
}

export function clearHostOrgId(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(HOST_ORG_STORAGE_KEY);
}

export function hostOrgFromGrant(
  host: Record<string, unknown> | null | undefined
): string | null {
  if (!host) return null;
  const id = host.organization_id;
  return typeof id === "string" && id.trim() ? id.trim() : null;
}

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
