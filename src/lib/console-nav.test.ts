import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { PLATFORM_NAV } from "@/app/dashboard/platform-nav";
import { PRODUCT_NAV_MANIFESTS } from "@/app/dashboard/product-nav";
import type { PortalControls } from "@/hooks/use-portal-controls";
import {
  buildConsoleNav,
  isConsoleScope,
  validateManifests,
  type ConsoleNav,
  type NavContext,
  type ProductNavManifest,
} from "@/lib/console-nav";

const NO_GRANTS: PortalControls = {
  org_admin: false,
  groups: [],
  can_invite_members: false,
  can_assign_group: false,
  can_mint_keys: false,
  can_checkout: false,
  can_see_host_status: false,
  can_see_leases: false,
  can_use_ir_door: false,
  can_export_ir_receipts: false,
};

function controls(overrides: Partial<PortalControls>): PortalControls {
  return { ...NO_GRANTS, ...overrides };
}

function ctx(pathname: string, overrides: Partial<NavContext> = {}): NavContext {
  return {
    pathname,
    controls: undefined,
    controlsError: false,
    platformAdmin: false,
    consoleScope: isConsoleScope(PRODUCT_NAV_MANIFESTS, pathname),
    ...overrides,
  };
}

function build(context: NavContext): ConsoleNav {
  return buildConsoleNav(PLATFORM_NAV, PRODUCT_NAV_MANIFESTS, context);
}

function section(nav: ConsoleNav, id: string) {
  return nav.sections.find((s) => s.id === id);
}

function labels(nav: ConsoleNav, id: string, groupId?: string): string[] {
  const found = section(nav, id);
  const groups = found?.groups.filter((g) => groupId === undefined || g.id === groupId) ?? [];
  return groups.flatMap((g) => g.items.map((i) => i.label));
}

function active(nav: ConsoleNav): string[] {
  return nav.sections.flatMap((s) => s.groups.flatMap((g) => g.items.filter((i) => i.active).map((i) => `${s.id}:${i.id}`)));
}

const RENTER = controls({ groups: ["renter"], can_checkout: true });
const HOST = controls({ groups: ["host"], can_see_host_status: true });
const BOTH = controls({ groups: ["host", "renter"], can_checkout: true, can_see_host_status: true });
const ADMIN = controls({ org_admin: true, groups: ["host", "renter"], can_checkout: true, can_mint_keys: true });

describe("manifest merging", () => {
  const widget: ProductNavManifest = {
    id: "widget",
    label: "Widget",
    href: "/dashboard/widget",
    basePath: "/dashboard/widget",
    items: [{ id: "widget-home", label: "Home", href: "/dashboard/widget", match: "exact" }],
    contributes: {
      monitoring: [{ id: "widget-status", label: "Widget status", href: "/dashboard/widget/status" }],
      billing: [{ id: "widget-invoices", label: "Widget invoices", href: "/dashboard/widget/invoices" }],
    },
  };
  const gadget: ProductNavManifest = {
    id: "gadget",
    label: "Gadget",
    href: "/dashboard/gadget",
    basePath: "/dashboard/gadget",
    items: [{ id: "gadget-home", label: "Home", href: "/dashboard/gadget" }],
  };
  const platform = PLATFORM_NAV;

  it("places products between Home and the platform sections in registration order", () => {
    const nav = buildConsoleNav(platform, [widget, gadget], ctx("/dashboard", { consoleScope: true }));
    expect(nav.sections.map((s) => s.id)).toEqual(["home", "widget", "gadget", "monitoring", "iam", "billing", "settings"]);
    expect(section(nav, "widget")?.kind).toBe("product");
    expect(section(nav, "iam")?.kind).toBe("platform");
  });

  it("appends product contributions after the platform entries of a section", () => {
    const nav = buildConsoleNav(platform, [widget, gadget], ctx("/dashboard", { consoleScope: true }));
    expect(labels(nav, "monitoring")).toEqual(["Widget status"]);
    expect(labels(nav, "billing")).toEqual(["Payments", "Widget invoices"]);
  });

  it("omits a section with no visible entries", () => {
    const nav = buildConsoleNav(platform, [gadget], ctx("/dashboard", { consoleScope: true }));
    expect(section(nav, "monitoring")).toBeUndefined();
  });

  it("drops contributions from a product that is not visible", () => {
    const hidden = { ...widget, visible: () => false };
    const nav = buildConsoleNav(platform, [hidden, gadget], ctx("/dashboard", { consoleScope: true }));
    expect(section(nav, "widget")).toBeUndefined();
    expect(labels(nav, "billing")).toEqual(["Payments"]);
  });

  it("expands only the product that owns the current route", () => {
    const nav = buildConsoleNav(platform, [widget, gadget], ctx("/dashboard/gadget/item", { consoleScope: true }));
    expect(section(nav, "gadget")?.expanded).toBe(true);
    expect(section(nav, "widget")?.expanded).toBe(false);
  });

  it("rejects duplicate products, overlapping paths and entries outside the product", () => {
    expect(() => validateManifests([widget, { ...gadget, id: "widget" }])).toThrow(/Duplicate/);
    expect(() => validateManifests([widget, { ...gadget, basePath: "/dashboard/widget/sub", href: "/dashboard/widget/sub", items: [] }])).toThrow(/overlap/);
    expect(() =>
      validateManifests([{ ...gadget, contributes: { settings: [{ id: "x", label: "X", href: "/dashboard/settings" }] } }])
    ).toThrow(/outside/);
    expect(() => validateManifests(PRODUCT_NAV_MANIFESTS)).not.toThrow();
  });

  it("registers Hypermesh and AIuditor from their own manifests", () => {
    const nav = build(ctx("/dashboard", { controls: ADMIN, platformAdmin: true }));
    expect(nav.sections.filter((s) => s.kind === "product").map((s) => s.id)).toEqual(["hypermesh", "aiuditor"]);
  });

  it("links only to routes that exist in the app", () => {
    const appDir = path.resolve(__dirname, "../app");
    const hrefs = new Set<string>([
      ...PLATFORM_NAV.flatMap((s) => s.items.map((i) => i.href)),
      ...PRODUCT_NAV_MANIFESTS.flatMap((m) => [
        m.href,
        ...(m.accountHref ? [m.accountHref] : []),
        ...(m.items ?? []).map((i) => i.href),
        ...(m.groups ?? []).flatMap((g) => [...g.items, ...(g.whenHidden ? [g.whenHidden] : [])].map((i) => i.href)),
        ...Object.values(m.contributes ?? {}).flatMap((items) => (items ?? []).map((i) => i.href)),
      ]),
    ]);
    for (const href of hrefs) {
      const route = href.split("?")[0];
      expect(existsSync(path.join(appDir, route, "page.tsx")), route).toBe(true);
    }
  });
});

describe("active entry and breadcrumbs", () => {
  it("marks one exact entry and ends the breadcrumb on the current page", () => {
    const nav = build(ctx("/dashboard/users", { platformAdmin: true }));
    expect(active(nav)).toEqual(["iam:users"]);
    expect(nav.breadcrumbs).toEqual([{ label: "IAM & Admin" }, { label: "Users", current: true }]);
  });

  it("keeps the parent entry active on nested pages and links back to it", () => {
    const nav = build(ctx("/dashboard/hypermesh/renter/leases/lease-1", { controls: RENTER }));
    expect(active(nav)).toEqual(["hypermesh:leases"]);
    expect(nav.breadcrumbs).toEqual([
      { label: "Hypermesh", href: "/dashboard/hypermesh" },
      { label: "Rent", href: "/dashboard/hypermesh/renter" },
      { label: "Leases", href: "/dashboard/hypermesh/renter/leases" },
    ]);
  });

  it("does not light up section home entries on nested pages", () => {
    const nav = build(ctx("/dashboard/hypermesh/renter/catalog", { controls: RENTER }));
    expect(active(nav)).toEqual(["hypermesh:catalog"]);
    const home = build(ctx("/dashboard/marketplace"));
    expect(active(home)).toEqual(["home:marketplace"]);
  });

  it("prefers the product entry when Monitoring links to the same page", () => {
    const nav = build(ctx("/dashboard/hypermesh/performance/runs/run-1", { controls: HOST }));
    expect(active(nav)).toEqual(["hypermesh:performance"]);
    expect(labels(nav, "monitoring")).toEqual(["Host status", "Benchmark runs"]);
  });

  it("names the product on routes reached only through links, such as enrollment and approval", () => {
    for (const pathname of [
      "/dashboard/hypermesh/enroll",
      "/dashboard/hypermesh/host/approve/request-1",
      "/dashboard/hypermesh/renter/checkout/return",
    ]) {
      const nav = build(ctx(pathname, { controls: BOTH }));
      expect(active(nav), pathname).toEqual([]);
      expect(nav.breadcrumbs, pathname).toEqual([{ label: "Hypermesh", href: "/dashboard/hypermesh" }]);
    }
  });

  it("has no breadcrumb outside every section", () => {
    expect(build(ctx("/dashboard/unknown")).breadcrumbs).toEqual([]);
  });
});

describe("role gating", () => {
  it("shows renter pages only to renters and keeps the host entry point", () => {
    const nav = build(ctx("/dashboard/hypermesh", { controls: RENTER }));
    expect(labels(nav, "hypermesh", "rent")).toContain("Catalog");
    expect(labels(nav, "hypermesh", "host")).toEqual([]);
    expect(labels(nav, "hypermesh", "hypermesh")).toEqual(["Overview", "Bots", "Host compute"]);
    expect(section(nav, "monitoring")).toBeUndefined();
    expect(labels(nav, "billing")).toEqual(["Hypermesh receipts"]);
  });

  it("shows host pages and host monitoring only to hosts", () => {
    const nav = build(ctx("/dashboard/hypermesh", { controls: HOST }));
    expect(labels(nav, "hypermesh", "host")).toEqual(["Home", "Enroll", "Earnings", "Benchmarks and fleet", "Node", "Audit", "Performance"]);
    expect(labels(nav, "hypermesh", "rent")).toEqual([]);
    expect(labels(nav, "hypermesh", "hypermesh")).toEqual(["Overview", "Bots", "Rent compute"]);
    expect(labels(nav, "monitoring")).toEqual(["Host status", "Benchmark runs"]);
  });

  it("stacks renter and host when both are granted", () => {
    const nav = build(ctx("/dashboard/hypermesh", { controls: BOTH }));
    expect(section(nav, "hypermesh")?.groups.map((g) => g.label ?? g.id)).toEqual(["hypermesh", "Rent", "Host"]);
    expect(labels(nav, "hypermesh", "hypermesh")).toEqual(["Overview", "Bots"]);
  });

  it("keeps both entry points without operational pages while controls are loading or failing", () => {
    for (const state of [{ controls: undefined }, { controls: undefined, controlsError: true }]) {
      const nav = build(ctx("/dashboard/hypermesh", state));
      expect(labels(nav, "hypermesh")).toEqual(["Overview", "Bots", "Rent compute", "Host compute"]);
      const join = section(nav, "hypermesh")?.groups[0].items.slice(2).map((i) => i.href);
      expect(join).toEqual(["/dashboard/hypermesh/enroll?as=renter", "/dashboard/hypermesh/enroll?as=host"]);
    }
  });

  it("gives admins neither renter nor host pages but shows AIuditor", () => {
    const nav = build(ctx("/dashboard/hypermesh", { controls: ADMIN }));
    expect(labels(nav, "hypermesh")).toEqual(["Overview", "Bots", "Rent compute", "Host compute"]);
    expect(section(nav, "aiuditor")).toBeDefined();
  });

  it("shows AIuditor only with an admin, IR door or IR receipt grant", () => {
    expect(section(build(ctx("/dashboard", { controls: RENTER })), "aiuditor")).toBeUndefined();
    expect(section(build(ctx("/dashboard", { controls: controls({ can_use_ir_door: true }) })), "aiuditor")).toBeDefined();
    expect(section(build(ctx("/dashboard", { controls: controls({ can_export_ir_receipts: true }) })), "aiuditor")).toBeDefined();
  });

  it("shows API keys only to platform admins", () => {
    expect(labels(build(ctx("/dashboard")), "iam")).not.toContain("API keys");
    expect(labels(build(ctx("/dashboard", { platformAdmin: true })), "iam")).toContain("API keys");
  });

  it("hides console-only entries inside Hypermesh and keeps them elsewhere", () => {
    expect(isConsoleScope(PRODUCT_NAV_MANIFESTS, "/dashboard/hypermesh/host")).toBe(false);
    expect(isConsoleScope(PRODUCT_NAV_MANIFESTS, "/dashboard/aiuditor")).toBe(true);
    expect(isConsoleScope(PRODUCT_NAV_MANIFESTS, "/dashboard/users")).toBe(true);
    const product = build(ctx("/dashboard/hypermesh", { controls: BOTH }));
    expect(product.sections.map((s) => s.id)).toEqual(["hypermesh", "monitoring", "billing", "settings"]);
    expect(labels(product, "settings")).toEqual(["Hypermesh account"]);
    const consoleNav = build(ctx("/dashboard", { controls: BOTH }));
    expect(labels(consoleNav, "home")).toEqual(["Dashboard", "Help", "Marketplace", "AI"]);
    expect(labels(consoleNav, "iam")).toEqual(["Users", "Groups", "Roles", "ACL", "Machines"]);
    expect(labels(consoleNav, "settings")).toEqual(["Console settings", "Register", "Hypermesh account"]);
  });
});
