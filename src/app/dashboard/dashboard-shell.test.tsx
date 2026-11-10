import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DashboardShell } from "@/app/dashboard/dashboard-shell";
import type { PortalControls } from "@/hooks/use-portal-controls";

const state = vi.hoisted(() => ({
  pathname: "/dashboard",
  controls: undefined as PortalControls | undefined,
  role: null as string | null,
  accountLoads: 0,
  tenantLoads: 0,
}));

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: "authenticated", data: { user: { email: "owner@example.com" } } }),
  signOut: vi.fn(),
}));
vi.mock("@/hooks/use-portal-controls", () => ({
  usePortalControls: () => ({ data: state.controls, isError: false }),
}));
vi.mock("@/hooks/use-account-me", () => ({
  canManageApiKeys: (role: string | null | undefined) => role === "admin",
  useAccountMe: () => {
    state.accountLoads += 1;
    return { data: state.role ? { role: { name: state.role } } : undefined };
  },
}));
vi.mock("@/components/tenant-switcher", () => ({
  TenantSwitcher: () => {
    state.tenantLoads += 1;
    return <div>Tenant switcher</div>;
  },
}));
vi.mock("@/components/theme-mode-toggle", () => ({ ThemeModeToggle: () => null }));

const BASE: PortalControls = {
  org_admin: false,
  groups: [],
  can_invite_members: false,
  can_assign_group: false,
  can_mint_keys: false,
  can_checkout: false,
  can_see_host_status: false,
  can_see_leases: false,
  can_use_ir_door: false,
  can_export_ir_receipts: false,
};

beforeEach(() => {
  state.pathname = "/dashboard";
  state.controls = undefined;
  state.role = null;
  state.accountLoads = 0;
  state.tenantLoads = 0;
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

function renderShell(pathname: string) {
  state.pathname = pathname;
  return render(
    <DashboardShell>
      <h1>Page</h1>
    </DashboardShell>
  );
}

describe("console shell", () => {
  it("does not mount unsupported legacy screens or advertise them in a scoped console", () => {
    vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
    state.pathname = "/dashboard/acl";
    const legacyScreen = vi.fn(() => <div>Legacy screen</div>);
    const LegacyScreen = legacyScreen;
    render(<DashboardShell><LegacyScreen /></DashboardShell>);
    expect(screen.getByRole("heading", { name: "Feature unavailable" })).toBeInTheDocument();
    expect(legacyScreen).not.toHaveBeenCalled();
    for (const label of ["ACL", "AI", "Marketplace", "Roles", "Register"]) {
      expect(screen.queryByRole("link", { name: label, exact: true })).not.toBeInTheDocument();
    }
  });
  it("renders one sidebar, the tenant switcher, the account menu and breadcrumbs on platform pages", () => {
    renderShell("/dashboard/groups");
    expect(screen.getAllByRole("complementary")).toHaveLength(1);
    expect(screen.getByText("Tenant switcher")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Account" })).toBeInTheDocument();
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(crumbs).getByText("IAM & Admin")).toBeInTheDocument();
    expect(within(crumbs).getByText("Groups")).toHaveAttribute("aria-current", "page");
    const iam = screen.getByRole("navigation", { name: "IAM & Admin" });
    expect(within(iam).getByRole("link", { name: "Groups" })).toHaveAttribute("aria-current", "page");
    expect(within(iam).getByRole("link", { name: "Users" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading", { name: "Page" }));
  });

  it("shows API keys to platform admins only", () => {
    renderShell("/dashboard");
    expect(screen.queryByRole("link", { name: "API keys" })).not.toBeInTheDocument();
    cleanup();
    state.role = "admin";
    renderShell("/dashboard");
    expect(screen.getByRole("link", { name: "API keys" })).toHaveAttribute("href", "/dashboard/api-keys");
  });

  it("collapses products to their heading outside their routes", () => {
    state.controls = { ...BASE, can_use_ir_door: true };
    renderShell("/dashboard");
    expect(screen.getByRole("link", { name: "Hypermesh" })).toHaveAttribute("href", "/dashboard/hypermesh");
    expect(screen.getByRole("link", { name: "AIuditor" })).toHaveAttribute("href", "/dashboard/aiuditor");
    expect(screen.queryByRole("link", { name: "Overview" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "AIuditor" })).not.toBeInTheDocument();
  });

  it("expands AIuditor on its routes when granted and hides it otherwise", () => {
    state.controls = { ...BASE, can_export_ir_receipts: true };
    renderShell("/dashboard/aiuditor/inbox");
    const aiuditor = screen.getByRole("navigation", { name: "AIuditor" });
    expect(within(aiuditor).getByRole("link", { name: "Inbox" })).toHaveAttribute("aria-current", "page");
    cleanup();
    state.controls = BASE;
    renderShell("/dashboard");
    expect(screen.queryByRole("link", { name: "AIuditor" })).not.toBeInTheDocument();
  });

  it("does not load platform tenants or the platform account inside Hypermesh", () => {
    state.controls = { ...BASE, groups: ["renter"], can_checkout: true };
    renderShell("/dashboard/hypermesh/renter/leases/lease-1");
    expect(state.accountLoads).toBe(0);
    expect(state.tenantLoads).toBe(0);
    expect(screen.getByRole("complementary")).toHaveTextContent("Hypermesh");
    expect(screen.queryByRole("navigation", { name: "Network administration" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "IAM & Admin" })).not.toBeInTheDocument();
    const rent = screen.getByRole("navigation", { name: "Rent" });
    expect(within(rent).getByRole("link", { name: "Leases" })).toHaveAttribute("aria-current", "page");
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(crumbs).getByRole("link", { name: "Hypermesh" })).toHaveAttribute("href", "/dashboard/hypermesh");
    expect(within(crumbs).getByRole("link", { name: "Leases" })).toHaveAttribute("href", "/dashboard/hypermesh/renter/leases");
  });

  it("offers the configured current-context selector inside product routes without loading platform account data", () => {
    vi.stubEnv("NEXT_PUBLIC_AUTH_SCOPES_REQUIRED", "true");
    renderShell("/dashboard/hypermesh/renter/access");
    expect(screen.getByText("Tenant switcher")).toBeInTheDocument();
    expect(state.accountLoads).toBe(0);
  });

  it("keeps Network administration on the console shell only", () => {
    renderShell("/dashboard/groups");
    // Without operator claims the staff nav stays hidden; Hypermesh routes must not mount it.
    expect(screen.queryByRole("navigation", { name: "Network administration" })).not.toBeInTheDocument();
  });

  it("loads the platform account and tenants on console routes", () => {
    renderShell("/dashboard/aiuditor");
    expect(state.accountLoads).toBeGreaterThan(0);
    expect(state.tenantLoads).toBeGreaterThan(0);
  });
});

vi.mock("@/lib/use-marketplace-selection", () => ({useMarketplaceSelection: () => ({tenantId:null,error:null})}));
