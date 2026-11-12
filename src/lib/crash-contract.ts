/** A closed telemetry schema: never accept error text, stacks, URLs or identity. */
export const crashKinds = ["unhandled-error", "unhandled-rejection", "render-error", "server-error", "upstream-error"] as const;
export type CrashKind = typeof crashKinds[number];
export const upstreamServices = ["gateway", "user", "acl", "marketplace", "payment", "ai", "api-keys", "router"] as const;
export type UpstreamService = typeof upstreamServices[number];
export type ReleaseTag = { version?: string; color?: string };
export type UpstreamTag = ReleaseTag & { service: UpstreamService };
export type CrashReport = {
  schema: "portal.crash.v1";
  source: "browser" | "server";
  kind: CrashKind;
  portal: ReleaseTag;
  upstream?: UpstreamTag;
  attribution: "complete" | "incomplete";
};

export function releaseTag(version: unknown, color: unknown): ReleaseTag {
  const result: ReleaseTag = {};
  // Release identifiers only, not arbitrary strings supplied by an exception.
  if (typeof version === "string" && version.length <= 96 &&
      /^(?:v?\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?|[a-f0-9]{40}|[a-f0-9]{64})$/.test(version)) result.version = version;
  if (typeof color === "string" && ["blue", "green", "canary", "stable", "test", "control"].includes(color)) result.color = color;
  return result;
}

export function crashReport(source: CrashReport["source"], kind: CrashKind, portal: ReleaseTag, upstream?: UpstreamTag): CrashReport {
  const own = releaseTag(portal.version, portal.color);
  const peer = upstream && upstreamServices.includes(upstream.service)
    ? { service: upstream.service, ...releaseTag(upstream.version, upstream.color) } : undefined;
  return { schema: "portal.crash.v1", source, kind, portal: own, ...(peer ? { upstream: peer } : {}),
    // Unknown upstream association cannot be counted as an attributed success.
    attribution: (own.version || own.color) && peer && (peer.version || peer.color) ? "complete" : "incomplete" };
}

export function parseBrowserCrash(value: unknown): CrashReport | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some(key => !["schema", "source", "kind", "portal", "upstream", "attribution"].includes(key)) ||
      row.schema !== "portal.crash.v1" || row.source !== "browser" || !crashKinds.includes(row.kind as CrashKind)) return null;
  const tag = (input: unknown, upstream = false): input is ReleaseTag & { service?: UpstreamService } => {
    if (!input || typeof input !== "object" || Array.isArray(input)) return false;
    const data = input as Record<string, unknown>;
    if (Object.keys(data).some(key => !["version", "color", ...(upstream ? ["service"] : [])].includes(key))) return false;
    const safe = releaseTag(data.version, data.color);
    return (data.version === undefined || data.version === safe.version) &&
      (data.color === undefined || data.color === safe.color) &&
      (!upstream || upstreamServices.includes(data.service as UpstreamService));
  };
  if (!tag(row.portal) || (row.upstream !== undefined && !tag(row.upstream, true))) return null;
  return crashReport("browser", row.kind as CrashKind, row.portal, row.upstream as UpstreamTag | undefined);
}
