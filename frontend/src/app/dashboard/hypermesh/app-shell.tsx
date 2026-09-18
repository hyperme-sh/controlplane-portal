"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, type ReactNode } from "react";

import {
  BrandControls,
  BrandProvider,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import {
  canUseHostSell,
  sessionRoleFromControls,
  type PortalRole,
} from "@/app/dashboard/hypermesh/role";
import { usePortalControls } from "@/hooks/use-portal-controls";

const TEST_PLANE_COPY =
  "Test plane — card charges use test keys until live lease is enabled.";

export function HypermeshAppShell({ children }: { children: ReactNode }) {
  return (
    <BrandProvider>
      <ShellFrame>{children}</ShellFrame>
    </BrandProvider>
  );
}

function ShellFrame({ children }: { children: ReactNode }) {
  const { ground, reader } = useBrand();
  return (
    <div className="hm-instrument" data-ground={ground} data-reader={reader}>
      <TestPlaneBanner />
      <RoleNav />
      {children}
    </div>
  );
}

export function TestPlaneBanner() {
  return (
    <p className="hm-banner" role="status">
      {TEST_PLANE_COPY}
    </p>
  );
}

const RENTER_LINKS = [
  { href: "/dashboard/hypermesh/renter", label: "Home" },
  { href: "/dashboard/hypermesh/renter/catalog", label: "Catalog" },
  { href: "/dashboard/hypermesh/renter/leases", label: "Leases" },
  { href: "/dashboard/hypermesh/renter/receipts", label: "Receipts" },
  { href: "/dashboard/hypermesh/renter/keys", label: "Keys" },
] as const;

const HOST_LINKS = [
  { href: "/dashboard/hypermesh/host", label: "Home" },
  { href: "/dashboard/hypermesh/host/enroll", label: "Enroll" },
  { href: "/dashboard/hypermesh/host/earnings", label: "Earnings" },
  { href: "/dashboard/hypermesh/host/node", label: "Node" },
] as const;

function sessionLabel(role: PortalRole): string {
  if (role === "host") return "Host";
  if (role === "admin") return "Admin";
  return "Renter";
}

export function RoleNav() {
  const pathname = usePathname() ?? "/dashboard/hypermesh";
  const { data: controls } = usePortalControls();
  const role = sessionRoleFromControls(controls);

  const sub = useMemo(() => {
    if (role === "host") return HOST_LINKS;
    if (role === "renter") return RENTER_LINKS;
    return [];
  }, [role]);

  return (
    <div className="hm-shell-nav">
      <div className="hm-role-row">
        <p className="hm-signal text-xs uppercase tracking-widest">Hypermesh</p>
        <p className="hm-role-nav" aria-label="Hypermesh session">
          <span className="hm-role-on">{sessionLabel(role)}</span>
        </p>
        <Link href="/dashboard/hypermesh/enroll" className="hm-org-link">
          Get started
        </Link>
        <Link href="/dashboard/hypermesh" className="hm-org-link">
          Org and groups
        </Link>
        <BrandControls />
      </div>
      {pathname !== "/dashboard/hypermesh" && sub.length > 0 && (
        <nav className="hm-subnav" aria-label={sessionLabel(role)}>
          {sub.map((item) => {
            const homeHref =
              role === "host"
                ? "/dashboard/hypermesh/host"
                : "/dashboard/hypermesh/renter";
            const active =
              item.href === homeHref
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
      )}
      {pathname === "/dashboard/hypermesh" && role !== "admin" && (
        <LandingStrip role={role} />
      )}
    </div>
  );
}

function LandingStrip({ role }: { role: PortalRole }) {
  if (canUseHostSell(role)) {
    return (
      <p className="hm-muted mt-2 text-sm">
        Optional landing — not a second sign-up. Open{" "}
        <Link href="/dashboard/hypermesh/host">host home</Link> or stay on org
        and groups.
      </p>
    );
  }
  return (
    <p className="hm-muted mt-2 text-sm">
      Optional landing — not a second sign-up. Open{" "}
      <Link href="/dashboard/hypermesh/renter">renter home</Link> or stay on org
      and groups.
    </p>
  );
}
