import { TenantSwitcher } from "@/components/tenant-switcher";
import Link from "next/link";

const nav = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/dashboard/users", label: "Users" },
  { href: "/dashboard/acl", label: "ACL" },
  { href: "/dashboard/marketplace", label: "Marketplace" },
  { href: "/dashboard/ai", label: "AI" },
  { href: "/dashboard/payments", label: "Payments" },
  { href: "/dashboard/settings", label: "Settings" },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      <aside className="w-56 border-r border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-950">
        <div className="mb-6 font-semibold">Panopticon</div>
        <nav className="flex flex-col gap-1 text-sm">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded px-2 py-1 hover:bg-neutral-200 dark:hover:bg-neutral-800"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-end gap-4 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
          <TenantSwitcher />
        </header>
        <div className="flex-1 p-6">{children}</div>
      </div>
    </div>
  );
}
