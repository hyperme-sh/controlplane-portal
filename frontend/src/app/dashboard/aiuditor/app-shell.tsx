"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import {
  BrandControls,
  BrandProvider,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";

const LINKS = [
  { href: "/dashboard/aiuditor", label: "Home" },
  { href: "/dashboard/aiuditor/connections", label: "Connections" },
  { href: "/dashboard/aiuditor/inbox", label: "Inbox" },
  { href: "/dashboard/aiuditor/policy", label: "Policy" },
  { href: "/dashboard/aiuditor/contracts", label: "Contracts" },
  { href: "/dashboard/aiuditor/violations", label: "Violations" },
  { href: "/dashboard/aiuditor/services", label: "Services" },
  { href: "/dashboard/aiuditor/org", label: "Org" },
  { href: "/dashboard/aiuditor/receipts", label: "Receipts" },
  { href: "/dashboard/aiuditor/keys", label: "Keys" },
] as const;

export function AiuditorAppShell({ children }: { children: ReactNode }) {
  return (
    <BrandProvider>
      <ShellFrame>{children}</ShellFrame>
    </BrandProvider>
  );
}

function ShellFrame({ children }: { children: ReactNode }) {
  const { ground, reader } = useBrand();
  const pathname = usePathname() ?? "/dashboard/aiuditor";
  return (
    <div className="hm-instrument" data-ground={ground} data-reader={reader}>
      <div className="hm-shell-nav">
        <div className="hm-role-row">
          <p className="hm-signal text-xs uppercase tracking-widest">AIuditor</p>
          <Link href="/dashboard/hypermesh" className="hm-org-link">
            Hypermesh
          </Link>
          <BrandControls />
        </div>
        <div className="hm-nav-block">
          <p>AIuditor</p>
          <nav className="hm-subnav" aria-label="AIuditor">
            {LINKS.map((item) => {
              const active =
                item.href === "/dashboard/aiuditor"
                  ? pathname === item.href
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={active ? "hm-sub-on" : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
      {children}
    </div>
  );
}
