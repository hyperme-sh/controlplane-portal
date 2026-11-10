import type { components } from "@/lib/schema/legacy-monolith-api";

export type SociACLPredicate = components["schemas"]["SociACLPredicate"];
export type SociACLShareLinkCreate = components["schemas"]["SociACLShareLinkCreate"];
export type SociACLRequestContext = components["schemas"]["SociACLRequestContext"];
export type SociACLResourceKind = components["schemas"]["SociACLResourceKind"];
export type SociACLShareMode = components["schemas"]["SociACLShareMode"];
export type PoliticalViewCategory = components["schemas"]["PoliticalViewCategory"];

export type SociACLDecision = {
  decision: "allow" | "deny" | "challenge" | "notify_owner";
  reason_code: string;
  matched_predicates: string[];
};

export type SociACLShareLinkOwnerView = {
  share_id: string;
  token_prefix: string;
  mode: SociACLShareMode;
  active: boolean;
  resource_kind: SociACLResourceKind;
  resource_descriptor: { [key: string]: unknown };
  predicate: SociACLPredicate;
  expires_at?: string | null;
  uses_remaining?: number | null;
  owner_user_id?: string | null;
  group_id?: string | null;
  created_by?: string | null;
  created_at?: string | null;
};

export const MILES_TO_KM = 1.609344;

const TOKEN_LIKE =
  /(?:token|bearer|authorization)[=:\s]+[A-Za-z0-9_\-+/=]{8,}/gi;
const LONG_URLSAFE = /(?<![A-Za-z0-9_\-])[A-Za-z0-9_\-]{20,}(?![A-Za-z0-9_\-])/g;

export function milesToKm(miles: number): number {
  return miles * MILES_TO_KM;
}

export function parseOptionalNumber(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function parseCsvList(raw: string): string[] | null {
  const items = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length ? items : null;
}

export function emptyToNull(raw: string): string | null {
  const t = raw.trim();
  return t ? t : null;
}

export function distanceToKm(raw: string, unit: "km" | "mi"): number | null {
  const n = parseOptionalNumber(raw);
  if (n === null) return null;
  return unit === "mi" ? milesToKm(n) : n;
}

export function buildPredicate(input: {
  minVerificationLevel: string;
  minVouchCount: string;
  maxDistance: string;
  distanceUnit: "km" | "mi";
  politicalTolerance: string;
  memberOfGroupId: string;
  handleAllowlist: string;
  handleBlocklist: string;
}): SociACLPredicate {
  const political = emptyToNull(input.politicalTolerance) as
    | PoliticalViewCategory
    | null;
  return {
    min_verification_level: parseOptionalNumber(input.minVerificationLevel),
    min_vouch_count: parseOptionalNumber(input.minVouchCount),
    max_distance_km: distanceToKm(input.maxDistance, input.distanceUnit),
    required_political_tolerance: political,
    member_of_group_id: emptyToNull(input.memberOfGroupId),
    cross_network_handle_allowlist: parseCsvList(input.handleAllowlist),
    cross_network_handle_blocklist: parseCsvList(input.handleBlocklist),
  };
}

export function buildShareCreateBody(input: {
  resourceKind: SociACLResourceKind;
  ownerUserId: string;
  resourceUserId: string;
  resourceGroupId: string;
  bundleLabel: string;
  mode: SociACLShareMode;
  maxUses: string;
  expiresAt: string;
  predicate: SociACLPredicate;
}): SociACLShareLinkCreate {
  const descriptor: { [key: string]: unknown } = {};
  if (input.resourceKind === "user") {
    const id = emptyToNull(input.resourceUserId) ?? emptyToNull(input.ownerUserId);
    if (id) descriptor.user_id = id;
  } else if (input.resourceKind === "group") {
    const id =
      emptyToNull(input.resourceGroupId) ??
      emptyToNull(input.predicate.member_of_group_id ?? "");
    if (id) descriptor.group_id = id;
  } else if (emptyToNull(input.bundleLabel)) {
    descriptor.label = input.bundleLabel.trim();
  }
  const maxUses = parseOptionalNumber(input.maxUses);
  return {
    resource_kind: input.resourceKind,
    owner_user_id: emptyToNull(input.ownerUserId),
    group_id:
      input.resourceKind === "group"
        ? emptyToNull(input.resourceGroupId)
        : emptyToNull(input.predicate.member_of_group_id ?? ""),
    resource_descriptor: descriptor,
    predicate: input.predicate,
    mode: input.mode,
    expires_at: emptyToNull(input.expiresAt),
    max_uses: maxUses !== null && maxUses >= 1 ? Math.floor(maxUses) : null,
  };
}

export function buildViewerContext(input: {
  sub: string;
  verificationLevel: string;
  vouchCount: string;
  distanceKm: string;
  politicalView: string;
  crossNetworkHandle: string;
}): SociACLRequestContext {
  const political = emptyToNull(input.politicalView) as
    | PoliticalViewCategory
    | null;
  const distance = parseOptionalNumber(input.distanceKm);
  return {
    sub: emptyToNull(input.sub),
    verification_level: parseOptionalNumber(input.verificationLevel),
    vouch_count: parseOptionalNumber(input.vouchCount),
    distance_km: distance,
    distance_source: distance !== null ? "client" : null,
    political_view: political,
    cross_network_handle: emptyToNull(input.crossNetworkHandle),
  };
}

export function summarizePolicy(input: {
  predicate: SociACLPredicate;
  resourceKind: SociACLResourceKind;
  mode: SociACLShareMode;
  bundleLabel: string;
  ownerLabel?: string | null;
  groupLabel?: string | null;
}): string {
  const who: string[] = [];
  if (input.ownerLabel) who.push(`owner ${input.ownerLabel}`);
  if (input.predicate.min_verification_level != null) {
    who.push(`verification ≥ ${input.predicate.min_verification_level}`);
  }
  if (input.predicate.member_of_group_id) {
    who.push(`member of ${input.groupLabel ?? "a tenant group"}`);
  }
  if (who.length === 0) who.push("any requester");

  let what = input.resourceKind.replace("_", " ");
  if (input.resourceKind === "attribute_bundle" && input.bundleLabel.trim()) {
    what = `attribute bundle “${input.bundleLabel.trim()}”`;
  }

  const constraints: string[] = [];
  if (input.predicate.max_distance_km != null) {
    constraints.push(`within ${input.predicate.max_distance_km} km`);
  }
  if (input.predicate.min_vouch_count != null) {
    constraints.push(`at least ${input.predicate.min_vouch_count} vouch(es)`);
  }
  if (input.predicate.required_political_tolerance) {
    constraints.push(
      `political view ${input.predicate.required_political_tolerance}`
    );
  }
  if (input.predicate.cross_network_handle_allowlist?.length) {
    constraints.push("handle on allowlist");
  }
  if (input.predicate.cross_network_handle_blocklist?.length) {
    constraints.push("handle not on blocklist");
  }

  const constraintText =
    constraints.length > 0 ? constraints.join("; ") : "no extra constraints";
  return `${input.mode.replaceAll("_", " ")} ${what} for ${who.join(", ")}. ${constraintText}. Distance and vouch are advisory unless a verified source is supplied.`;
}

export function redactSecrets(text: string): string {
  return text.replace(TOKEN_LIKE, "[redacted]").replace(LONG_URLSAFE, "[redacted]");
}

export function safeErrorMessage(error: unknown, fallback: string): string {
  const raw = error instanceof Error && error.message ? error.message : fallback;
  const cleaned = redactSecrets(raw).trim();
  return cleaned || fallback;
}

export function decisionLabel(decision: SociACLDecision["decision"]): string {
  switch (decision) {
    case "allow":
      return "Allow";
    case "deny":
      return "Deny";
    case "challenge":
      return "Challenge";
    case "notify_owner":
      return "Notify owner";
    default:
      return decision;
  }
}

export function reasonLabel(code: string): string {
  const labels: Record<string, string> = {
    released: "Predicates matched; share released.",
    notify_only_mode: "Predicates matched; owner is notified only.",
    negotiate_mode: "Predicates matched; negotiation required.",
    verification_level: "Viewer verification is below the minimum.",
    vouch_count: "Viewer vouch count is below the minimum.",
    distance_required: "Distance is required but was not supplied.",
    distance: "Viewer is outside the maximum distance.",
    political_view_required: "A political view is required but was not supplied.",
    political_tolerance: "Viewer political view does not match the filter.",
    handle_blocked: "Viewer handle is on the blocklist.",
    handle_not_allowed: "Viewer handle is not on the allowlist.",
    revoked: "Share has been revoked.",
    expired: "Share has expired.",
    no_uses: "Share has no uses remaining.",
    invalid_predicate: "Stored predicate is invalid.",
    casbin_denied: "Casbin denied evaluate on this share.",
    sub_required_for_group: "A requester id is required for the group check.",
    invalid_sub_uuid: "Requester id is not a valid UUID.",
    not_group_member: "Requester is not a member of the required group.",
    ok: "OK",
  };
  return labels[code] ?? code;
}

export function predicateSummary(pred: SociACLPredicate): string {
  const parts: string[] = [];
  if (pred.min_verification_level != null) {
    parts.push(`v≥${pred.min_verification_level}`);
  }
  if (pred.max_distance_km != null) {
    parts.push(`≤${pred.max_distance_km}km`);
  }
  if (pred.min_vouch_count != null) {
    parts.push(`vouch≥${pred.min_vouch_count}`);
  }
  if (pred.required_political_tolerance) {
    parts.push(pred.required_political_tolerance);
  }
  if (pred.member_of_group_id) parts.push("group");
  return parts.length ? parts.join(", ") : "open";
}
