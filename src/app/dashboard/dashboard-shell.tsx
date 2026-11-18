"use client";

import Link from "next/link";
import { publicSetting } from "@/lib/public-runtime-config";
import { ownerFeatureAvailable } from "@/lib/owner-feature-availability";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { AccountClosureNavigation } from "@/components/account-closure-navigation";
import { OperatorNavigation } from "@/components/operator-navigation";

import { PLATFORM_NAV } from "@/app/dashboard/platform-nav";
import { PRODUCT_NAV_MANIFESTS } from "@/app/dashboard/product-nav";
import { TenantSwitcher } from "@/components/tenant-switcher";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { Button } from "@/components/ui/button";
import { canManageApiKeys, useAccountMe } from "@/hooks/use-account-me";
import { usePortalControls } from "@/hooks/use-portal-controls";
import {
  buildConsoleNav,
  productForPath,
  type Breadcrumb,
  type NavContext,
  type ProductNavManifest,
  type ResolvedSection,
} from "@/lib/console-nav";
import { cn } from "@/lib/utils";

const CONSOLE_SETTINGS_HREF = "/dashboard/settings";

/**
 * One console shell for every dashboard route: a left nav built from the
 * platform sections and product manifests, a top bar and breadcrumbs.
 */
export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/dashboard";
  if (!ownerFeatureAvailable(pathname, publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true")) {
    return <ConsoleScopeShell pathname={pathname}><div role="status"><h1 className="text-xl font-semibold">Feature unavailable</h1><p>This feature is not available in this console.</p><Link href="/dashboard">Back to your workspace</Link></div></ConsoleScopeShell>;
  }
  const product = productForPath(PRODUCT_NAV_MANIFESTS, pathname);
  if (product?.isolatePlatformData) {
    return (
      <ProductScopeShell pathname={pathname} product={product}>
        {children}
      </ProductScopeShell>
    );
  }
  return <ConsoleScopeShell pathname={pathname}>{children}</ConsoleScopeShell>;
}

function ConsoleScopeShell({ pathname, children }: { pathname: string; children: ReactNode }) {
  const { data: me } = useAccountMe();
  const { data: controls, isError } = usePortalControls();
  const ctx: NavContext = {
    pathname,
    controls,
    controlsError: isError,
    platformAdmin: canManageApiKeys(me?.role?.name) || Boolean(controls?.can_mint_keys),
    consoleScope: true,
  };
  return (
    <ShellFrame ctx={ctx} brand={publicSetting("NEXT_PUBLIC_PORTAL_BRAND") || "Hypermesh"} switcher={<TenantSwitcher />} accountHref={CONSOLE_SETTINGS_HREF}>
      {children}
    </ShellFrame>
  );
}

/** Product routes that do not load the platform tenant directory or account endpoint. */
function ProductScopeShell({
  pathname,
  product,
  children,
}: {
  pathname: string;
  product: ProductNavManifest;
  children: ReactNode;
}) {
  const { data: controls, isError } = usePortalControls();
  const ctx: NavContext = {
    pathname,
    controls,
    controlsError: isError,
    platformAdmin: false,
    consoleScope: false,
  };
  return (
    <ShellFrame ctx={ctx} brand={publicSetting("NEXT_PUBLIC_PORTAL_BRAND") || product.label} switcher={publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true" ? <TenantSwitcher /> : null} accountHref={product.accountHref ?? product.href}>
      {children}
    </ShellFrame>
  );
}

function ShellFrame({
  ctx,
  brand,
  switcher,
  accountHref,
  children,
}: {
  ctx: NavContext;
  brand: string;
  switcher: ReactNode;
  accountHref: string;
  children: ReactNode;
}) {
  const { pathname, controls, controlsError, platformAdmin, consoleScope } = ctx;
  const [openPath, setOpenPath] = useState<string | null>(null);
  const menuOpen = openPath === pathname;
  const nav = useMemo(
    () => buildConsoleNav(PLATFORM_NAV.map(section => ({ ...section, items: section.items.filter(item => ownerFeatureAvailable(item.href, publicSetting("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED") === "true")) })), PRODUCT_NAV_MANIFESTS, { pathname, controls, controlsError, platformAdmin, consoleScope }),
    [pathname, controls, controlsError, platformAdmin, consoleScope]
  );
  return (
    <div className="portal-shell flex min-h-screen flex-col md:flex-row">
      <aside
        aria-label="Console navigation"
        className="shrink-0 border-b border-border bg-sidebar p-4 text-sidebar-foreground md:w-60 md:border-r md:border-b-0"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
          <Link href="/dashboard" aria-label={`${brand} workspace home`} className="portal-wordmark">{brand}</Link>
          <button type="button" className="rounded border border-border px-3 py-2 text-sm md:hidden"
            aria-expanded={menuOpen} aria-controls="portal-navigation"
            onClick={() => setOpenPath(menuOpen ? null : pathname)}>Menu</button>
        </div>
        <div id="portal-navigation" className={cn("flex-col gap-5 pt-5 text-sm md:flex", menuOpen ? "flex" : "hidden")}>
          <OperatorNavigation overviewOnly={!consoleScope} />
          <AccountClosureNavigation />
          {nav.sections.map((section) => (
            <NavSection key={section.id} section={section} />
          ))}
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-end gap-4 border-b border-border px-4 py-3">
          {switcher}
          {productForPath(PRODUCT_NAV_MANIFESTS, pathname)?.id !== "hypermesh" && <ThemeModeToggle />}
          <AccountMenu accountHref={accountHref} />
        </header>
        <Breadcrumbs items={nav.breadcrumbs} />
        <main className="flex-1 p-6">{children}</main>
        <footer className="flex justify-between border-t border-border px-6 py-4 text-sm text-muted-foreground">
          <a className="hover:underline" href="https://fyberlabs.com">Fyber Labs</a>
          <a className="hover:underline" href="mailto:contact@fyberlabs.com">Contact</a>
        </footer>
      </div>
    </div>
  );
}

const itemClass = (active: boolean) =>
  cn(
    "block rounded px-2 py-1 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
    active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
  );

function NavSection({ section }: { section: ResolvedSection }) {
  if (section.kind === "product") {
    return (
      <div>
        <Link
          href={section.href ?? "#"}
          className={cn(
            "block rounded px-2 py-1 font-semibold hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            section.active && !section.expanded && "bg-sidebar-accent"
          )}
        >
          {section.label}
        </Link>
        {section.expanded &&
          section.groups.map((group) => {
            const links = (
              <nav aria-label={group.label ?? section.label} className="flex flex-col gap-0.5">
                {group.items.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    aria-current={item.active ? "page" : undefined}
                    className={itemClass(item.active)}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            );
            return group.label ? (
              <details key={group.id} open={group.items.some((item) => item.active)} className="mt-1 pl-2">
                <summary className="cursor-pointer rounded px-2 py-2 font-medium">{group.label}</summary>
                {links}
              </details>
            ) : <div key={group.id} className="mt-1 pl-2">{links}</div>;
          })}
      </div>
    );
  }
  const items = section.groups.flatMap((g) => g.items);
  return (
    <div>
      <p className="px-2 pb-1 text-xs uppercase tracking-wide text-muted-foreground">{section.label}</p>
      <nav aria-label={section.label} className="flex flex-col gap-0.5">
        {items.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            className={itemClass(item.active)}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

function Breadcrumbs({ items }: { items: Breadcrumb[] }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" className="px-6 pt-4 text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((crumb, index) => (
          <li key={`${crumb.label}-${index}`} className="flex items-center gap-1">
            {index > 0 && <span aria-hidden="true">/</span>}
            {crumb.current ? (
              <span aria-current="page" className="text-foreground">
                {crumb.label}
              </span>
            ) : crumb.href ? (
              <Link href={crumb.href} className="hover:text-foreground hover:underline">
                {crumb.label}
              </Link>
            ) : (
              <span>{crumb.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function AccountMenu({ accountHref }: { accountHref: string }) {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const name = session?.user?.name;
  const email = session?.user?.email;
  return (
    <div ref={root} className="relative">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        Account
      </Button>
      {open && (
        <div
          id={menuId}
          className="absolute right-0 z-50 mt-2 flex w-64 flex-col gap-2 rounded-md border border-border bg-popover p-3 text-sm text-popover-foreground shadow-md"
        >
          {(name || email) && (
            <div className="min-w-0">
              {name && <p className="truncate font-medium">{name}</p>}
              {email && <p className="truncate text-muted-foreground">{email}</p>}
            </div>
          )}
          <Link href={accountHref} className="hover:underline" onClick={() => setOpen(false)}>
            Account settings
          </Link>
          <button type="button" className="text-left hover:underline" onClick={() => { window.location.assign("/signout"); }}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
