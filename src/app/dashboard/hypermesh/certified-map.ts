import type {
  CatalogEntry,
  CertifiedHostRef,
  RenterCatalogEntry,
  RenterHost,
} from "@/hooks/use-hypermesh";

export function certifiedCatalogIds(host: RenterHost): string[] {
  return host.certified_catalog_ids ?? [];
}

export function certifiedHostRefs(entry: CatalogEntry): CertifiedHostRef[] {
  return entry.certified_hosts ?? [];
}

export function isCertifiedPair(host: RenterHost, catalogId: string): boolean {
  return certifiedCatalogIds(host).includes(catalogId);
}

/** Today's lease gate: certified host and a certified catalog row with a digest and a rate. */
export function leaseGateOpen(
  host: { certified: boolean },
  entry: CatalogEntry
): boolean {
  if (!host.certified || entry.certified !== true) return false;
  if (!(entry.image_digest ?? "").trim()) return false;
  const rate = entry.tokens_per_sec;
  return typeof rate === "number" && Number.isFinite(rate) && rate > 0;
}

export function leasableWithoutPair(host: RenterHost, entry: CatalogEntry): boolean {
  if (isCertifiedPair(host, entry.id)) return false;
  if (certifiedHostRefs(entry).some((row) => row.device_id === host.device_id)) {
    return false;
  }
  return leaseGateOpen(host, entry);
}

export function mergeCertifiedHosts(
  entries: CatalogEntry[],
  renterRows: RenterCatalogEntry[] | null | undefined
): CatalogEntry[] {
  const byId = new Map(
    (renterRows ?? []).map((row) => [row.id, row.certified_hosts ?? []])
  );
  return entries.map((entry) => ({
    ...entry,
    certified_hosts: byId.has(entry.id)
      ? (byId.get(entry.id) ?? [])
      : (entry.certified_hosts ?? []),
  }));
}

export function catalogLabel(entries: CatalogEntry[], id: string): string {
  return entries.find((row) => row.id === id)?.artifact_name || id;
}
