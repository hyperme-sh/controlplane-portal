"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import {
  BrandControls,
  BrandProvider,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import {
  defaultRoleFromInvite,
  readLastRole,
  roleFromPath,
  writeLastRole,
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

export function RoleNav() {
  const pathname = usePathname() ?? "/dashboard/hypermesh";
  const { data: controls } = usePortalControls();
  const pathRole = roleFromPath(pathname);
  const [stored, setStored] = useState<PortalRole | null>(null);
  useEffect(() => {
    setStored(readLastRole());
  }, []);
  const fallback = defaultRoleFromInvite(controls?.groups, stored);
  const role: PortalRole = pathRole ?? fallback;

  useEffect(() => {
    if (pathRole) writeLastRole(pathRole);
  }, [pathRole]);

  const sub = useMemo(
    () => (role === "host" ? HOST_LINKS : RENTER_LINKS),
    [role]
  );

  return (
    <div className="hm-shell-nav">
      <div className="hm-role-row">
        <p className="hm-signal text-xs uppercase tracking-widest">Hypermesh</p>
        <nav className="hm-role-nav" aria-label="Hypermesh role">
          <RoleLink
            href="/dashboard/hypermesh/renter"
            label="Renter"
            active={role === "renter"}
            onPick={() => writeLastRole("renter")}
          />
          <RoleLink
            href="/dashboard/hypermesh/host"
            label="Host"
            active={role === "host"}
            onPick={() => writeLastRole("host")}
          />
        </nav>
        <Link href="/dashboard/hypermesh" className="hm-org-link">
          Org and groups
        </Link>
        <BrandControls />
      </div>
      {pathname !== "/dashboard/hypermesh" && (
        <nav className="hm-subnav" aria-label={role === "host" ? "Host" : "Renter"}>
          {sub.map((item) => {
            const active =
              item.href === `/dashboard/hypermesh/${role}`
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
      {pathname === "/dashboard/hypermesh" && <LandingStrip role={fallback} />}
    </div>
  );
}

function RoleLink({
  href,
  label,
  active,
  onPick,
}: {
  href: string;
  label: string;
  active: boolean;
  onPick: () => void;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={active ? "hm-role-on" : undefined}
      onClick={onPick}
    >
      {label}
    </Link>
  );
}

function LandingStrip({ role }: { role: PortalRole }) {
  const href =
    role === "host"
      ? "/dashboard/hypermesh/host"
      : "/dashboard/hypermesh/renter";
  return (
    <p className="hm-muted mt-2 text-sm">
      Optional landing — not a second sign-up. Open{" "}
      <Link href={href}>{role === "host" ? "host" : "renter"} home</Link>{" "}
      or stay on org and groups.
    </p>
  );
}
