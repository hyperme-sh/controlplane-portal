/**
 * Console navigation model.
 *
 * The platform owns the Home, Monitoring, IAM & Admin, Billing and Settings
 * sections. Products register their own section through a nav manifest and
 * may contribute entries to the Monitoring, Billing and Settings sections.
 * Everything here is pure so the shell, tests and products share one model.
 */
import type { PortalControls } from "@/hooks/use-portal-controls";

export type NavContext = {
  pathname: string;
  controls?: PortalControls | null;
  controlsError: boolean;
  /** Platform administrator (API keys and other admin-only console tools). */
  platformAdmin: boolean;
  /** False inside a product that does not load platform console data. */
  consoleScope: boolean;
};

/**
 * prefix: active on the href and any nested path (default).
 * exact: active on the href only.
 * none: never active (for example a link that carries a query string).
 */
export type NavMatch = "prefix" | "exact" | "none";

export type NavItem = {
  id: string;
  label: string;
  href: string;
  match?: NavMatch;
  visible?: (ctx: NavContext) => boolean;
  /** Shown only where the platform console is loaded. */
  consoleOnly?: boolean;
};

export type NavGroup = {
  id: string;
  label: string;
  items: readonly NavItem[];
  visible?: (ctx: NavContext) => boolean;
  /** Entry point shown in place of the group items when the group is hidden. */
  whenHidden?: NavItem;
};

export type PlatformSectionId = "home" | "monitoring" | "iam" | "billing" | "settings";
export type ContributableSectionId = Exclude<PlatformSectionId, "home">;

export type PlatformSection = {
  id: PlatformSectionId;
  label: string;
  items: readonly NavItem[];
};

export type ProductNavManifest = {
  id: string;
  label: string;
  /** Product landing page; the section heading links here. */
  href: string;
  /** Every product entry must live under this path. */
  basePath: string;
  /**
   * Routes under basePath do not load the platform tenant directory or the
   * platform account endpoint. Console-only entries are hidden there.
   */
  isolatePlatformData?: boolean;
  /** Account page used by the account menu while inside this product. */
  accountHref?: string;
  visible?: (ctx: NavContext) => boolean;
  items?: readonly NavItem[];
  groups?: readonly NavGroup[];
  contributes?: Partial<Record<ContributableSectionId, readonly NavItem[]>>;
};

export type ResolvedItem = { id: string; label: string; href: string; active: boolean };
export type ResolvedGroup = { id: string; label?: string; items: ResolvedItem[] };
export type ResolvedSection = {
  id: string;
  label: string;
  kind: "platform" | "product";
  href?: string;
  expanded: boolean;
  active: boolean;
  groups: ResolvedGroup[];
};
export type Breadcrumb = { label: string; href?: string; current?: boolean };
export type ConsoleNav = {
  sections: ResolvedSection[];
  breadcrumbs: Breadcrumb[];
  activeProduct: ProductNavManifest | null;
};

const SECTION_ORDER_BEFORE_PRODUCTS: PlatformSectionId[] = ["home"];
const SECTION_ORDER_AFTER_PRODUCTS: PlatformSectionId[] = ["monitoring", "iam", "billing", "settings"];

function hrefPath(href: string): string {
  const cut = href.search(/[?#]/);
  return cut === -1 ? href : href.slice(0, cut);
}

export function isWithin(pathname: string, basePath: string): boolean {
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

export function productForPath(
  manifests: readonly ProductNavManifest[],
  pathname: string
): ProductNavManifest | null {
  return manifests.find((m) => isWithin(pathname, m.basePath)) ?? null;
}

export function isConsoleScope(manifests: readonly ProductNavManifest[], pathname: string): boolean {
  return !productForPath(manifests, pathname)?.isolatePlatformData;
}

/** Fails loudly when a manifest would collide with another product or leave its own path. */
export function validateManifests(manifests: readonly ProductNavManifest[]): void {
  const ids = new Set<string>();
  for (const manifest of manifests) {
    if (ids.has(manifest.id)) throw new Error(`Duplicate product nav manifest: ${manifest.id}`);
    ids.add(manifest.id);
    for (const other of manifests) {
      if (other !== manifest && isWithin(other.basePath, manifest.basePath)) {
        throw new Error(`Product nav paths overlap: ${manifest.id} and ${other.id}`);
      }
    }
    const entries: NavItem[] = [
      ...(manifest.items ?? []),
      ...(manifest.groups ?? []).flatMap((g) => [...g.items, ...(g.whenHidden ? [g.whenHidden] : [])]),
      ...Object.values(manifest.contributes ?? {}).flatMap((items) => [...(items ?? [])]),
    ];
    for (const href of [manifest.href, manifest.accountHref, ...entries.map((e) => e.href)]) {
      if (href !== undefined && !isWithin(hrefPath(href), manifest.basePath)) {
        throw new Error(`${manifest.id} nav entry ${href} is outside ${manifest.basePath}`);
      }
    }
  }
}

function matchScore(item: NavItem, pathname: string): number {
  const match = item.match ?? "prefix";
  if (match === "none") return -1;
  const path = hrefPath(item.href);
  if (pathname === path) return path.length;
  if (match === "prefix" && pathname.startsWith(`${path}/`)) return path.length;
  return -1;
}

function shown(item: NavItem, ctx: NavContext): boolean {
  if (item.consoleOnly && !ctx.consoleScope) return false;
  return item.visible ? item.visible(ctx) : true;
}

type Draft = { section: ResolvedSection; sources: { group: ResolvedGroup; item: NavItem; resolved: ResolvedItem }[] };

function draftItems(items: readonly NavItem[], ctx: NavContext) {
  return items.filter((item) => shown(item, ctx));
}

function platformDraft(
  section: PlatformSection,
  manifests: readonly ProductNavManifest[],
  ctx: NavContext
): Draft | null {
  const contributed =
    section.id === "home"
      ? []
      : manifests.flatMap((m) => [...(m.contributes?.[section.id as ContributableSectionId] ?? [])]);
  const items = draftItems([...section.items, ...contributed], ctx);
  if (items.length === 0) return null;
  const group: ResolvedGroup = { id: section.id, items: [] };
  const sources = items.map((item) => {
    const resolved: ResolvedItem = { id: item.id, label: item.label, href: item.href, active: false };
    group.items.push(resolved);
    return { group, item, resolved };
  });
  return {
    section: { id: section.id, label: section.label, kind: "platform", expanded: true, active: false, groups: [group] },
    sources,
  };
}

function productDraft(manifest: ProductNavManifest, ctx: NavContext): Draft {
  // A hidden group's entry point joins the product's top-level entries, so a
  // labeled group only appears when its operational pages are available.
  const top = draftItems(manifest.items ?? [], ctx);
  const labeled: { id: string; label?: string; items: NavItem[] }[] = [];
  for (const group of manifest.groups ?? []) {
    const open = group.visible ? group.visible(ctx) : true;
    if (open) {
      const items = draftItems(group.items, ctx);
      if (items.length > 0) labeled.push({ id: group.id, label: group.label, items });
    } else if (group.whenHidden && shown(group.whenHidden, ctx)) {
      top.push(group.whenHidden);
    }
  }
  const groups = top.length > 0 ? [{ id: manifest.id, items: top }, ...labeled] : labeled;
  const section: ResolvedSection = {
    id: manifest.id,
    label: manifest.label,
    kind: "product",
    href: manifest.href,
    expanded: isWithin(ctx.pathname, manifest.basePath),
    active: false,
    groups: [],
  };
  const sources: Draft["sources"] = [];
  for (const g of groups) {
    const group: ResolvedGroup = { id: g.id, label: g.label, items: [] };
    section.groups.push(group);
    for (const item of g.items) {
      const resolved: ResolvedItem = { id: item.id, label: item.label, href: item.href, active: false };
      group.items.push(resolved);
      sources.push({ group, item, resolved });
    }
  }
  return { section, sources };
}

export function buildConsoleNav(
  platform: readonly PlatformSection[],
  manifests: readonly ProductNavManifest[],
  ctx: NavContext
): ConsoleNav {
  validateManifests(manifests);
  const visibleProducts = manifests.filter((m) => (m.visible ? m.visible(ctx) : true));
  const byId = new Map(platform.map((s) => [s.id, s]));
  const platformDrafts = (ids: PlatformSectionId[]) =>
    ids
      .map((id) => byId.get(id))
      .filter((s): s is PlatformSection => Boolean(s))
      .map((s) => platformDraft(s, visibleProducts, ctx))
      .filter((d): d is Draft => d !== null);

  const before = platformDrafts(SECTION_ORDER_BEFORE_PRODUCTS);
  const products = visibleProducts.map((m) => productDraft(m, ctx));
  const after = platformDrafts(SECTION_ORDER_AFTER_PRODUCTS);

  // Product entries win ties so a page shared with Monitoring or Billing
  // stays highlighted inside its own product.
  let best: { draft: Draft; source: Draft["sources"][number]; score: number } | null = null;
  for (const draft of [...products, ...before, ...after]) {
    for (const source of draft.sources) {
      const score = matchScore(source.item, ctx.pathname);
      if (score >= 0 && (best === null || score > best.score)) best = { draft, source, score };
    }
  }

  const activeProduct = productForPath(manifests, ctx.pathname);
  const breadcrumbs: Breadcrumb[] = [];
  if (best) {
    best.source.resolved.active = true;
    best.draft.section.active = true;
    const { section } = best.draft;
    breadcrumbs.push(section.href ? { label: section.label, href: section.href } : { label: section.label });
    const { group } = best.source;
    if (group.label) {
      const first = group.items[0];
      breadcrumbs.push(first && first !== best.source.resolved ? { label: group.label, href: first.href } : { label: group.label });
    }
    const exact = ctx.pathname === hrefPath(best.source.item.href);
    breadcrumbs.push(
      exact ? { label: best.source.resolved.label, current: true } : { label: best.source.resolved.label, href: best.source.resolved.href }
    );
  } else if (activeProduct) {
    breadcrumbs.push({ label: activeProduct.label, href: activeProduct.href });
  }

  return {
    sections: [...before, ...products, ...after].map((d) => d.section),
    breadcrumbs,
    activeProduct,
  };
}
