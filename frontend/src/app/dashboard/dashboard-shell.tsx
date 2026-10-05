"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { showAiuditorNav } from "@/app/dashboard/hypermesh/role";
import { TenantSwitcher } from "@/components/tenant-switcher";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { canManageApiKeys, useAccountMe } from "@/hooks/use-account-me";
import { usePortalControls } from "@/hooks/use-portal-controls";
import { cn } from "@/lib/utils";

const navItems: {
  href: string;
  label: string;
  adminOnly?: boolean;
  aiuditorOnly?: boolean;
}[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/dashboard/users", label: "Users" },
  { href: "/dashboard/groups", label: "Groups" },
  { href: "/dashboard/roles", label: "Roles" },
  { href: "/dashboard/acl", label: "ACL" },
  { href: "/dashboard/marketplace", label: "Marketplace" },
  { href: "/dashboard/hypermesh", label: "Hypermesh" },
  { href: "/dashboard/aiuditor", label: "AIuditor", aiuditorOnly: true },
  { href: "/dashboard/ai", label: "AI" },
  { href: "/dashboard/payments", label: "Payments" },
  { href: "/dashboard/register", label: "Register" },
  { href: "/dashboard/machines", label: "Machines" },
  { href: "/dashboard/settings", label: "Settings" },
  { href: "/dashboard/api-keys", label: "API keys", adminOnly: true },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/dashboard/hypermesh" || pathname.startsWith("/dashboard/hypermesh/")) {
    return <main className="min-h-screen p-6">{children}</main>;
  }
  return <PlatformDashboardShell>{children}</PlatformDashboardShell>;
}

function PlatformDashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: me } = useAccountMe();
  const { data: controls } = usePortalControls();
  const showAdmin =
    canManageApiKeys(me?.role?.name) || Boolean(controls?.can_mint_keys);
  const showAiuditor = showAiuditorNav(controls);

  return (
    <div className="flex min-h-screen">
      <aside className="w-56 border-r border-border bg-sidebar p-4">
        <div className="mb-6 font-semibold text-sidebar-foreground">
          Panopticon
        </div>
        <nav className="flex flex-col gap-1 text-sm">
          {navItems.map((item) => {
            if (item.adminOnly && !showAdmin) return null;
            if (item.aiuditorOnly && !showAiuditor) return null;
            const active =
              pathname === item.href ||
              (item.href !== "/dashboard" &&
                pathname.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "rounded px-2 py-1 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  active && "bg-sidebar-accent text-sidebar-accent-foreground"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-end gap-4 border-b border-border px-4 py-3">
          <TenantSwitcher />
          <ThemeModeToggle />
        </header>
        <div className="flex-1 p-6">{children}</div>
      </div>
    </div>
  );
}
