import { showHostNav, showRenterNav } from "@/app/dashboard/hypermesh/role";
import type { NavContext, NavItem, ProductNavManifest } from "@/lib/console-nav";

const BASE = "/dashboard/hypermesh";

/** Operational renter pages need loaded portal controls with a renter grant. */
export function hypermeshRenterNavOn(ctx: NavContext): boolean {
  return Boolean(ctx.controls) && showRenterNav(ctx.controls);
}

export function hypermeshHostNavOn(ctx: NavContext): boolean {
  return showHostNav(ctx.controls);
}

const RENT: readonly NavItem[] = [
  { id: "renter-home", label: "Home", href: `${BASE}/renter`, match: "exact" },
  { id: "catalog", label: "Catalog", href: `${BASE}/renter/catalog` },
  { id: "hosts", label: "Hosts", href: `${BASE}/renter/hosts` },
  { id: "hardware", label: "Your Model", href: `${BASE}/renter/hardware` },
  { id: "leases", label: "Leases", href: `${BASE}/renter/leases` },
  { id: "access", label: "Call", href: `${BASE}/renter/access` },
  { id: "receipts", label: "Receipts", href: `${BASE}/renter/receipts` },
  { id: "keys", label: "Keys", href: `${BASE}/renter/keys` },
];

const HOST: readonly NavItem[] = [
  { id: "host-home", label: "Home", href: `${BASE}/host`, match: "exact" },
  { id: "host-enroll", label: "Enroll", href: `${BASE}/host/enroll` },
  { id: "earnings", label: "Earnings", href: `${BASE}/host/earnings` },
  { id: "fleet", label: "Benchmarks and fleet", href: `${BASE}/fleet` },
  { id: "node", label: "Node", href: `${BASE}/host/node` },
  { id: "audit", label: "Audit", href: `${BASE}/host/audit` },
  { id: "performance", label: "Performance", href: `${BASE}/performance` },
];

/**
 * Hypermesh navigation. Rent and Host stay discoverable before membership:
 * without the grant each group shows its enrollment entry point instead.
 */
export const hypermeshNavManifest: ProductNavManifest = {
  id: "hypermesh",
  label: "Hypermesh",
  href: BASE,
  basePath: BASE,
  isolatePlatformData: true,
  accountHref: `${BASE}/account`,
  items: [{ id: "overview", label: "Overview", href: BASE, match: "exact" },
    { id: "bots", label: "Bots", href: `${BASE}/bots` }],
  groups: [
    {
      id: "rent",
      label: "Rent",
      items: RENT,
      visible: hypermeshRenterNavOn,
      whenHidden: { id: "rent-join", label: "Rent compute", href: `${BASE}/enroll?as=renter`, match: "none" },
    },
    {
      id: "host",
      label: "Host",
      items: HOST,
      visible: hypermeshHostNavOn,
      whenHidden: { id: "host-join", label: "Host compute", href: `${BASE}/enroll?as=host`, match: "none" },
    },
  ],
  contributes: {
    monitoring: [
      { id: "host-status", label: "Host status", href: `${BASE}/host/node`, visible: hypermeshHostNavOn },
      { id: "benchmark-runs", label: "Benchmark runs", href: `${BASE}/performance`, visible: hypermeshHostNavOn },
    ],
    billing: [
      { id: "hypermesh-receipts", label: "Hypermesh receipts", href: `${BASE}/renter/receipts`, visible: hypermeshRenterNavOn },
    ],
    settings: [{ id: "hypermesh-account", label: "Hypermesh account", href: `${BASE}/account` }],
  },
};
