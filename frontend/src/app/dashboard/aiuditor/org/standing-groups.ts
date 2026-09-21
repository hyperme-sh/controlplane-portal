/** Slice-2 standing groups. Not a fourth object. Not a Hypermesh team. */
export const STANDING_ORG_GROUPS = [
  "host",
  "renter",
  "billing",
  "ir",
  "ir_export",
] as const;

export type StandingOrgGroup = (typeof STANDING_ORG_GROUPS)[number];

export function isStandingOrgGroup(name: string | null | undefined): boolean {
  const n = (name ?? "").trim().toLowerCase();
  return (STANDING_ORG_GROUPS as readonly string[]).includes(n);
}
