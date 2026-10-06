import { showAiuditorNav } from "@/app/dashboard/hypermesh/role";
import type { ProductNavManifest } from "@/lib/console-nav";

const BASE = "/dashboard/aiuditor";

/** AIuditor navigation, shown to admins and members with IR door or IR receipt access. */
export const aiuditorNavManifest: ProductNavManifest = {
  id: "aiuditor",
  label: "AIuditor",
  href: BASE,
  basePath: BASE,
  visible: (ctx) => showAiuditorNav(ctx.controls),
  items: [
    { id: "aiuditor-home", label: "Home", href: BASE, match: "exact" },
    { id: "connections", label: "Connections", href: `${BASE}/connections` },
    { id: "inbox", label: "Inbox", href: `${BASE}/inbox` },
    { id: "policy", label: "Policy", href: `${BASE}/policy` },
    { id: "contracts", label: "Contracts", href: `${BASE}/contracts` },
    { id: "violations", label: "Violations", href: `${BASE}/violations` },
    { id: "services", label: "Services", href: `${BASE}/services` },
    { id: "org", label: "Org", href: `${BASE}/org` },
    { id: "receipts", label: "Receipts", href: `${BASE}/receipts` },
    { id: "keys", label: "Keys", href: `${BASE}/keys` },
  ],
};
