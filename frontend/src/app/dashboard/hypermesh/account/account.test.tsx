import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HypermeshAccountPage from "./page";
import { DashboardShell } from "@/app/dashboard/dashboard-shell";
import { HypermeshAppShell, RoleNav } from "@/app/dashboard/hypermesh/app-shell";
import { BrandProvider } from "@/app/dashboard/hypermesh/brand-axes";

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
    render(<HypermeshAppShell><h1>Current page</h1></HypermeshAppShell>);
    const sidebar = screen.getByRole("complementary", { name: "Hypermesh sidebar" });
    expect(sidebar).toContainElement(screen.getByRole("link", { name: "Overview" }));
    expect(sidebar).toContainElement(screen.getByRole("link", { name: "Host compute" }));
    expect(sidebar).toContainElement(screen.getByRole("link", { name: "Rent compute" }));
    expect(sidebar).not.toContainElement(screen.getByRole("heading", { name: "Current page" }));
  });
  it("shows the sign-in account without platform registration or tenant management", () => {
    render(<DashboardShell><HypermeshAccountPage /></DashboardShell>);
    expect(screen.getByText("owner@example.com")).toBeInTheDocument();
    expect(screen.getByText(/no separate registration form/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Join as a host" })).toHaveAttribute("href", "/dashboard/hypermesh/enroll?as=host");
    expect(screen.getByRole("link", { name: "Join as a renter" })).toBeInTheDocument();
    expect(screen.queryByText("Panopticon")).not.toBeInTheDocument();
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
    render(<BrandProvider><RoleNav /></BrandProvider>);
    expect(screen.getByRole("link", { name: "Host compute" })).toHaveAttribute("href", "/dashboard/hypermesh/enroll?as=host");
    expect(screen.getByRole("link", { name: "Rent compute" })).toHaveAttribute("href", "/dashboard/hypermesh/enroll?as=renter");
    expect(screen.getByRole("status")).toHaveTextContent("Reconnecting your Hypermesh memberships");
    expect(screen.queryByRole("button", { name: "Retry memberships" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Host" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Renter" })).not.toBeInTheDocument();
  });
});
