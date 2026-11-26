const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const stable = "(?:0|[1-9][0-9]{0,8})";
const version = new RegExp("^(?:" + stable + "[.]){2}" + stable + "$");
const bundleVersion = /^(?:v)?(?:(?:0|[1-9][0-9]*)[.]){2}(?:0|[1-9][0-9]*)(?:-test[.](?:0|[1-9][0-9]*))?$/;

export function deployedBundleTag(): string | undefined {
  const tag = process.env.SPANOPTICON_BUNDLE_TAG;
  return tag && tag.length <= 128 && tag === tag.trim() && bundleVersion.test(tag) ? tag : undefined;
}

export function deployedTenantVersions(): Record<string, string> {
  const raw = process.env.PORTAL_TENANT_VERSIONS;
  if (!raw || raw.length > 32768) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

  const versions: Record<string, string> = {};
  for (const [id, value] of Object.entries(parsed)) {
    if (id.length === 36 && uuid.test(id) && typeof value === "string" && value === value.trim() && version.test(value)) {
      versions[id.toLowerCase()] = value;
    }
  }
  return versions;
}
