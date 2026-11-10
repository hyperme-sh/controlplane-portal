/** Legacy-only UI surfaces absent from the configured standalone owner contracts. */
const legacySurfaces = ["ai", "marketplace", "acl", "roles", "register"].map(name => `/dashboard/${name}`);

export function ownerFeatureAvailable(path: string, scopedOwners: boolean): boolean {
  return !scopedOwners || !legacySurfaces.some(base => path === base || path.startsWith(`${base}/`));
}
