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
  holdsHostNav,
  holdsRenterNav,
  isAdminSession,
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

function sessionLabels(role: PortalRole, showRenter: boolean, showHost: boolean) {
  if (role === "admin") return ["Admin"] as const;
  const labels: string[] = [];
  if (showRenter) labels.push("Renter");
  if (showHost) labels.push("Host");
  if (labels.length === 0) labels.push("Renter");
  return labels;
}

function SubNav({
  label,
  homeHref,
  pathname,
  items,
}: {
  label: string;
  homeHref: string;
  pathname: string;
  items: readonly { href: string; label: string }[];
}) {
  return (
    <nav className="hm-subnav" aria-label={label}>
      {items.map((item) => {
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
  );
}

export function RoleNav() {
  const pathname = usePathname() ?? "/dashboard/hypermesh";
  const { data: controls } = usePortalControls();
  const role = sessionRoleFromControls(controls);
  const showRenter = holdsRenterNav(controls);
  const showHost = holdsHostNav(controls);
  const admin = isAdminSession(controls);
  const labels = useMemo(
    () => sessionLabels(role, showRenter, showHost),
    [role, showRenter, showHost]
  );

  return (
    <div className="hm-shell-nav">
      <div className="hm-role-row">
        <p className="hm-signal text-xs uppercase tracking-widest">Hypermesh</p>
        <p className="hm-role-nav" aria-label="Hypermesh session">
          {labels.map((label) => (
            <span key={label} className="hm-role-on">
              {label}
            </span>
          ))}
        </p>
        <Link href="/dashboard/hypermesh/enroll" className="hm-org-link">
          Get started
        </Link>
        <Link href="/dashboard/hypermesh" className="hm-org-link">
          Org and groups
        </Link>
        <BrandControls />
      </div>
      {pathname !== "/dashboard/hypermesh" && showRenter && (
        <SubNav
          label="Renter"
          homeHref="/dashboard/hypermesh/renter"
          pathname={pathname}
          items={RENTER_LINKS}
        />
      )}
      {pathname !== "/dashboard/hypermesh" && showHost && (
        <SubNav
          label="Host"
          homeHref="/dashboard/hypermesh/host"
          pathname={pathname}
          items={HOST_LINKS}
        />
      )}
      {pathname === "/dashboard/hypermesh" && !admin && (showRenter || showHost) && (
        <LandingStrip showRenter={showRenter} showHost={showHost} />
      )}
    </div>
  );
}

function LandingStrip({
  showRenter,
  showHost,
}: {
  showRenter: boolean;
  showHost: boolean;
}) {
  if (showRenter && showHost) {
    return (
      <p className="hm-muted mt-2 text-sm">
        Optional landing — not a second sign-up. Open{" "}
        <Link href="/dashboard/hypermesh/renter">renter home</Link> or{" "}
        <Link href="/dashboard/hypermesh/host">host home</Link> or stay on org
        and groups.
      </p>
    );
  }
  if (showHost) {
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
