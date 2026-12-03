import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HypermeshAccountPage from "./page";
import DevicesPage from "./devices/page";
import { DashboardShell } from "@/app/dashboard/dashboard-shell";
import { HypermeshAppShell } from "@/app/dashboard/hypermesh/app-shell";

const state = vi.hoisted(() => ({ controls: undefined as undefined | { groups: string[], can_checkout: boolean }, error: false, loading: false, tokenKind: "tenant_session", switching: false, switchError: null as string | null, refetch: vi.fn() }));
const redirect = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/hypermesh/account", redirect }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated", data: { user: { email: "owner@example.com", name: "Owner" } } }), signOut: vi.fn() }));
vi.mock("@/hooks/use-portal-controls", () => ({ usePortalControls: () => ({ data: state.controls, isError: state.error, isLoading: state.loading, refetch: state.refetch }) }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => ({ tokenKind: state.tokenKind, switching: state.switching, switchError: state.switchError }) }));
vi.mock("@/hooks/use-account-me", () => ({ useAccountMe: () => { throw new Error("Must not load platform account"); } }));
vi.mock("@/components/tenant-switcher", () => ({ TenantSwitcher: () => { throw new Error("Must not load platform tenants"); } }));
afterEach(cleanup);
beforeEach(() => { state.controls = undefined; state.error = false; state.loading = false; state.tokenKind = "tenant_session"; state.switching = false; state.switchError = null; state.refetch.mockClear(); });

describe("Hypermesh account and product shell", () => {
  it("redirects saved device-transfer links to the account page", () => {
    DevicesPage();
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/dashboard/hypermesh/account");
  });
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
    state.controls = { groups: [], can_checkout: false };
    render(<DashboardShell><HypermeshAccountPage /></DashboardShell>);
    expect(screen.getByText("owner@example.com")).toBeInTheDocument();
    expect(screen.getByText(/no separate registration form/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Join as a host" })).toHaveAttribute("href", "/dashboard/hypermesh/enroll?as=host");
    expect(screen.getByRole("link", { name: "Join as a renter" })).toBeInTheDocument();
    expect(screen.queryByText("Spanopticon")).not.toBeInTheDocument();
    expect(screen.queryByText("Marketplace")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add another device/i })).not.toBeInTheDocument();
  });
  it("offers both dashboards when both memberships exist", () => {
    state.controls = { groups: ["host", "renter"], can_checkout: true };
    render(<HypermeshAccountPage />);
    expect(screen.getByRole("link", { name: "Host dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Renter dashboard" })).toBeInTheDocument();
  });
  it("keeps both activities discoverable when controls fail without granting operational nav", () => {
    state.controls = undefined;
    state.error = true;
    render(<DashboardShell><HypermeshAppShell><h1>Current page</h1></HypermeshAppShell></DashboardShell>);
    expect(screen.getByRole("link", { name: "Host compute" })).toHaveAttribute("href", "/dashboard/hypermesh/enroll?as=host");
    expect(screen.getByRole("link", { name: "Rent compute" })).toHaveAttribute("href", "/dashboard/hypermesh/enroll?as=renter");
    expect(screen.getByText("Reconnecting your Hypermesh memberships…")).toHaveAttribute("role", "status");
    expect(screen.queryByRole("button", { name: "Retry memberships" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Host" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Rent" })).not.toBeInTheDocument();
  });
  it("waits for delayed membership data before displaying either activity", () => {
    state.controls = undefined;
    state.loading = true;
    const view = render(<HypermeshAccountPage />);
    expect(screen.getByText("Loading memberships…")).toHaveAttribute("role", "status");
    expect(screen.queryByRole("link", { name: /Join as|dashboard/ })).not.toBeInTheDocument();
    state.loading = false;
    state.controls = { groups: ["host", "renter"], can_checkout: true };
    view.rerender(<HypermeshAccountPage />);
    expect(screen.getByRole("link", { name: "Host dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Renter dashboard" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Join as/ })).not.toBeInTheDocument();
  });
  it("hides prior membership during a scope switch and offers one recovery action", () => {
    state.controls = { groups: ["host", "renter"], can_checkout: true };
    state.switching = true;
    const view = render(<HypermeshAccountPage />);
    expect(screen.queryByRole("link", { name: /Join as|dashboard/ })).not.toBeInTheDocument();
    state.switching = false;
    state.switchError = "Scope unavailable";
    state.error = true;
    view.rerender(<HypermeshAccountPage />);
    expect(screen.getByRole("link", { name: "Reconnect your session" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Join as|dashboard/ })).not.toBeInTheDocument();
  });
  it("offers a read retry when membership is unavailable without showing enrollment", async () => {
    state.controls = undefined;
    state.error = true;
    render(<HypermeshAccountPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn’t load your memberships");
    expect(screen.queryByRole("link", { name: /Join as|dashboard/ })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalledOnce();
  });
  it("offers scope and enrollment recovery when no tenant session is available", () => {
    state.tokenKind = "none";
    state.controls = undefined;
    render(<HypermeshAccountPage />);
    expect(screen.getByRole("link", { name: "review access and enrollment" })).toHaveAttribute("href", "/dashboard/hypermesh/enroll");
    expect(screen.queryByText("Loading memberships…")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Join as|dashboard/ })).not.toBeInTheDocument();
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
