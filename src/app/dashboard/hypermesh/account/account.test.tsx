import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HypermeshAccountPage from "./page";
import { DashboardShell } from "@/app/dashboard/dashboard-shell";
import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";

const state = vi.hoisted(() => ({ controls: undefined as undefined | { groups: string[], can_checkout: boolean }, error: false }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/hypermesh/account" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated", data: { user: { email: "owner@example.com", name: "Owner" } } }), signOut: vi.fn() }));
vi.mock("@/hooks/use-portal-controls", () => ({ usePortalControls: () => ({ data: state.controls, isError: state.error, refetch: vi.fn() }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ switching: false, switchError: null }) }));
vi.mock("@/hooks/use-account-me", () => ({ useAccountMe: () => { throw new Error("Must not load platform account"); } }));
vi.mock("@/components/tenant-switcher", () => ({ TenantSwitcher: () => { throw new Error("Must not load platform tenants"); } }));
afterEach(cleanup);
beforeEach(() => { state.controls = undefined; state.error = false; });

describe("Hypermesh account and product shell", () => {
  it("keeps navigation in a persistent sidebar separate from page content", () => {
    render(<DashboardShell><HypermeshAppShell><h1>Current page</h1></HypermeshAppShell></DashboardShell>);
    const sidebar = screen.getByRole("complementary", { name: "Console navigation" });
    expect(sidebar).toContainElement(screen.getByRole("link", { name: "Overview" }));
    expect(sidebar).toContainElement(screen.getByRole("link", { name: "Host compute" }));
    expect(sidebar).toContainElement(screen.getByRole("link", { name: "Rent compute" }));
    expect(sidebar).not.toContainElement(screen.getByRole("heading", { name: "Current page" }));
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading", { name: "Current page" }));
  });
  it("shows the sign-in account without platform registration or tenant management", () => {
    render(<DashboardShell><HypermeshAccountPage /></DashboardShell>);
    expect(screen.getByText("owner@example.com")).toBeInTheDocument();
    expect(screen.getByText(/no separate registration form/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Join as a host" })).toHaveAttribute("href", "/dashboard/hypermesh/enroll?as=host");
    expect(screen.getByRole("link", { name: "Join as a renter" })).toBeInTheDocument();
    expect(screen.queryByText("(s)panopticon")).not.toBeInTheDocument();
    expect(screen.queryByText("Marketplace")).not.toBeInTheDocument();
  });
  it("offers both dashboards when both memberships exist", () => {
    state.controls = { groups: ["host", "renter"], can_checkout: true };
    render(<HypermeshAccountPage />);
    expect(screen.getByRole("link", { name: "Host dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Renter dashboard" })).toBeInTheDocument();
  });
  it("keeps both activities discoverable when controls fail without granting operational nav", () => {
    state.error = true;
    render(<DashboardShell><HypermeshAppShell><h1>Current page</h1></HypermeshAppShell></DashboardShell>);
    expect(screen.getByRole("link", { name: "Host compute" })).toHaveAttribute("href", "/dashboard/hypermesh/enroll?as=host");
    expect(screen.getByRole("link", { name: "Rent compute" })).toHaveAttribute("href", "/dashboard/hypermesh/enroll?as=renter");
    expect(screen.getByText("Reconnecting your Hypermesh memberships…")).toHaveAttribute("role", "status");
    expect(screen.queryByRole("button", { name: "Retry memberships" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Host" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Rent" })).not.toBeInTheDocument();
  });
  it("opens the account menu with the sign-in and the product account page", async () => {
    const user = userEvent.setup();
    render(<DashboardShell><h1>Current page</h1></DashboardShell>);
    const toggle = screen.getByRole("button", { name: "Account" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("owner@example.com")).not.toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("owner@example.com")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Account settings" })).toHaveAttribute("href", "/dashboard/hypermesh/account");
    await user.keyboard("{Escape}");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
});

vi.mock("@/lib/use-marketplace-selection", () => ({useMarketplaceSelection: () => ({tenantId:null,error:null})}));
