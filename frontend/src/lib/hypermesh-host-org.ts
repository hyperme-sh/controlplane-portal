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

export function resolveHostOrgId(
  hosts: readonly { host_org_id?: string | null }[]
): string | null {
  const fromHost = hosts.find((row) => row.host_org_id?.trim())?.host_org_id;
  if (fromHost?.trim()) return fromHost.trim();
  return readHostOrgId();
}
