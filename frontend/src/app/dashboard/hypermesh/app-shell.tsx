"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import type { ReactNode } from "react";

import {
  BrandControls,
  BrandProvider,
  useBrand,
} from "@/app/dashboard/hypermesh/brand-axes";
import {
  showAiuditorNav,
  showHostNav,
  showRenterNav,
  stackedGrantLabels,
} from "@/app/dashboard/hypermesh/role";
import { hypermeshJoinTarget } from "@/lib/auth-guard";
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
      <div className="hm-workspace">
        <aside className="hm-sidebar" aria-label="Hypermesh sidebar"><RoleNav /></aside>
        <div className="hm-page-content">{children}</div>
      </div>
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
  { href: "/dashboard/hypermesh/renter/hosts", label: "Hosts" },
  { href: "/dashboard/hypermesh/renter/hardware", label: "Your Model" },
  { href: "/dashboard/hypermesh/renter/leases", label: "Leases" },
  { href: "/dashboard/hypermesh/renter/access", label: "Call" },
  { href: "/dashboard/hypermesh/renter/receipts", label: "Receipts" },
  { href: "/dashboard/hypermesh/renter/keys", label: "Keys" },
] as const;

const HOST_LINKS = [
  { href: "/dashboard/hypermesh/host", label: "Home" },
  { href: "/dashboard/hypermesh/host/enroll", label: "Enroll" },
  { href: "/dashboard/hypermesh/host/earnings", label: "Earnings" },
  { href: "/dashboard/hypermesh/host/node", label: "Node" },
  { href: "/dashboard/hypermesh/host/audit", label: "Audit" },
  { href: "/dashboard/hypermesh/performance", label: "Performance" },
] as const;

export function RoleNav() {
  const pathname = usePathname() ?? "/dashboard/hypermesh";
  const { data: controls, isError, refetch } = usePortalControls();
  const { data: session } = useSession();
  const renterOn = showRenterNav(controls);
  const hostOn = showHostNav(controls);
  const aiuditorOn = showAiuditorNav(controls);
  const labels = stackedGrantLabels(controls);

  return (
    <div className="hm-shell-nav">
      <div className="hm-role-row">
        <p className="hm-signal text-xs uppercase tracking-widest">Hypermesh</p>
        <p className="hm-role-nav" aria-label="Hypermesh grants">
          {labels.map((label) => (
            <span key={label} className="hm-role-on">
              {label}
            </span>
          ))}
        </p>

        <Link href="/dashboard/hypermesh" className="hm-org-link">
          Overview
        </Link>
        {aiuditorOn && (
          <Link href="/dashboard/aiuditor" className="hm-org-link">
            AIuditor
          </Link>
        )}
        <Link href="/dashboard/hypermesh/account" className="hm-org-link">Account</Link>
        <span className="hm-muted text-sm">{session?.user?.email}</span>
        <details><summary>Appearance</summary><BrandControls /></details>
      </div>
      <nav aria-label="Hypermesh activities" className="hm-primary-nav">
        <Link href={renterOn && controls ? "/dashboard/hypermesh/renter" : "/dashboard/hypermesh/enroll?as=renter"}>Rent compute</Link>
        <Link href={hostOn ? "/dashboard/hypermesh/host" : "/dashboard/hypermesh/enroll?as=host"}>Host compute</Link>
        <Link href={hypermeshJoinTarget(pathname)}>Get started</Link>
      </nav>
      {session?.authError === "RefreshUnavailable" && <p role="status">Sign-in service temporarily unavailable. Reconnecting automatically…</p>}
      {session?.authError === "SignInRequired" && <p role="alert">Your sign-in has expired. <button onClick={() => void signIn("keycloak", { redirectTo: window.location.pathname + window.location.search })}>Sign in again</button></p>}
      {isError && <p role="alert">We couldn’t load your Hypermesh memberships. <button onClick={() => void refetch()}>Retry memberships</button></p>}
      {renterOn && controls && (
        <NavBlock
          label="Renter"
          homeHref="/dashboard/hypermesh/renter"
          pathname={pathname}
          links={RENTER_LINKS}
        />
      )}
      {hostOn && (
        <NavBlock
          label="Host"
          homeHref="/dashboard/hypermesh/host"
          pathname={pathname}
          links={HOST_LINKS}
        />
      )}
    </div>
  );
}

function NavBlock({
  label,
  homeHref,
  pathname,
  links,
}: {
  label: string;
  homeHref: string;
  pathname: string;
  links: readonly { href: string; label: string }[];
}) {
  return (
    <div className="hm-nav-block">
      <p>{label}</p>
      <nav className="hm-subnav" aria-label={label}>
        {links.map((item) => {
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
    </div>
  );
}
