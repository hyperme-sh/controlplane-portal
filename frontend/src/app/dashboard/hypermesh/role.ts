export type PortalRole = "renter" | "host";

export const LAST_ROLE_KEY = "hypermesh-last-role";

export function readLastRole(): PortalRole | null {
  if (typeof window === "undefined") return null;
  const value = localStorage.getItem(LAST_ROLE_KEY);
  return value === "renter" || value === "host" ? value : null;
}

export function writeLastRole(role: PortalRole): void {
  localStorage.setItem(LAST_ROLE_KEY, role);
}

export function defaultRoleFromInvite(
  groups: string[] | undefined,
  stored: PortalRole | null
): PortalRole {
  if (stored) return stored;
  const names = (groups ?? []).map((group) => group.trim().toLowerCase());
  if (names.includes("host") && !names.includes("renter")) return "host";
  return "renter";
}

export function roleFromPath(pathname: string): PortalRole | null {
  if (pathname.includes("/dashboard/hypermesh/host")) return "host";
  if (pathname.includes("/dashboard/hypermesh/renter")) return "renter";
  return null;
}
