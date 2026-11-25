import type { PlatformSection } from "@/lib/console-nav";

/** Sections owned by the platform console. Products add entries through their manifests. */
export const PLATFORM_NAV: readonly PlatformSection[] = [
  {
    id: "home",
    label: "Home",
    items: [
      { id: "dashboard", label: "Dashboard", href: "/dashboard", match: "exact", consoleOnly: true },
      { id: "marketplace", label: "Marketplace", href: "/dashboard/marketplace", consoleOnly: true },
      { id: "ai", label: "AI", href: "/dashboard/ai", consoleOnly: true },
    ],
  },
  { id: "monitoring", label: "Monitoring", items: [] },
  { id: "help", label: "Support", items: [{ id: "help", label: "Help", href: "/dashboard/help", consoleOnly: true }] },
  {
    id: "iam",
    label: "IAM & Admin",
    items: [
      { id: "users", label: "Users", href: "/dashboard/users", consoleOnly: true },
      { id: "groups", label: "Groups", href: "/dashboard/groups", consoleOnly: true },
      { id: "roles", label: "Roles", href: "/dashboard/roles", consoleOnly: true },
      { id: "acl", label: "ACL", href: "/dashboard/acl", consoleOnly: true },
      { id: "machines", label: "Machines", href: "/dashboard/machines", consoleOnly: true },
      {
        id: "api-keys",
        label: "API keys",
        href: "/dashboard/api-keys",
        consoleOnly: true,
        visible: (ctx) => ctx.platformAdmin,
      },
    ],
  },
  {
    id: "billing",
    label: "Billing",
    items: [{ id: "payments", label: "Payments", href: "/dashboard/payments", consoleOnly: true }],
  },
  {
    id: "settings",
    label: "Settings",
    items: [
      { id: "console-settings", label: "Console settings", href: "/dashboard/settings", consoleOnly: true },
      { id: "register", label: "Register", href: "/dashboard/register", consoleOnly: true },
    ],
  },
];
