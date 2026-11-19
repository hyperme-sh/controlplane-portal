import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OperatorNavigation } from "./operator-navigation";
vi.mock("@/lib/use-marketplace-selection", () => ({ useMarketplaceSelection: () => ({ tenantId: "configured", error: null }) }));
const eligibility = vi.hoisted(() => ({ available: false }));
vi.mock("@/components/configured-scope-sync", () => ({ useNetworkAdministrationAvailable: () => eligibility.available }));
const state = vi.hoisted(() => ({ switching: false, switchError: null as string | null, tokenKind: "tenant_session", accessToken: "" }));
vi.mock("@/components/tenant-session-context", () => ({ useTenantSession: () => state }));
function token(permissions: string[]) { state.accessToken = `header.${btoa(JSON.stringify({ permissions }))}.signature`; }
afterEach(() => { cleanup(); eligibility.available = false; state.switching = false; state.switchError = null; state.tokenKind = "tenant_session"; });
it("shows operator and benchmark links", () => {
 token(["operator:console", "operator:program"]); render(<OperatorNavigation />);
 expect(screen.getByRole("link", {name:"Host certification"})).toHaveAttribute("href", "/operator/hosts");
 expect(screen.getByRole("link", {name:"Benchmark review"})).toHaveAttribute("href", "/operator/benchmarks");
 expect(screen.getByRole("link", {name:"Administration overview"})).toHaveAttribute("href", "/operator");
});
it("separates program access", () => {
 token(["operator:console"]); render(<OperatorNavigation />);
 expect(screen.getByRole("link", {name:"Administration overview"})).toBeInTheDocument();
 expect(screen.queryByText("Benchmark review")).not.toBeInTheDocument();
});
it.each(["admin", "org:own", "host", "renter", "operator:program"])("does not elevate %s", (permission) => {
 token([permission]); render(<OperatorNavigation />); expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});
it.each(["switching", "error", "oidc"])("hides stale claims during %s", (mode) => {
 token(["operator:console"]);state.switching=mode==="switching";state.switchError=mode==="error"?"failed":null;state.tokenKind=mode==="oidc"?"oidc":"tenant_session";
 render(<OperatorNavigation />);expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

it("offers direct administration tasks in a product workspace", () => {
  eligibility.available = true;
  token(["operator:console", "operator:program"]);
  render(<OperatorNavigation overviewOnly />);
  expect(screen.getByRole("link", { name: "Network administration" })).toHaveAttribute("href", "/operator");
  expect(screen.getByRole("link", { name: "Host certification" })).toHaveAttribute("href", "/operator/hosts");
  expect(screen.getByRole("link", { name: "Benchmark review" })).toHaveAttribute("href", "/operator/benchmarks");
});

it("keeps the overview reachable after a failed scope exchange", () => {
  eligibility.available = true;
  state.switchError = "Could not establish current access";
  token(["operator:console", "operator:program"]);
  render(<OperatorNavigation />);
  expect(screen.getByRole("link", { name: "Network administration" })).toHaveAttribute("href", "/operator");
  expect(screen.queryByRole("link", { name: "Benchmark review" })).toBeNull();
});
