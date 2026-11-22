import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OperatorRoute } from "./operator-route";
const state = vi.hoisted(() => ({ hasScope: true, permissions: ["operator:console", "operator:program"], tenant: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" as string | null }));
vi.mock("next-auth/react", () => ({ useSession: () => ({status: "authenticated"}) }));
vi.mock("@/lib/use-marketplace-selection", () => ({useMarketplaceSelection: () => ({tenantId:state.tenant,error:null,ready:true})}));
vi.mock("@/components/tenant-session-context", () => ({useTenantSession: () => ({
 switching:false,switchError:null,tokenKind:state.hasScope ? "tenant_session" : "none",
 accessToken:"h."+btoa(JSON.stringify({permissions:state.permissions}))+".s",
})}));
vi.mock("@/app/operator/benchmarks/shape-review", () => ({ ShapeReview: () => <p>Live certification shapes</p> }));
vi.mock("@/app/operator/benchmarks/benchmark-review", () => ({BenchmarkReview: () => <p>Live benchmark review</p>}));
vi.mock("@/app/operator/hosts/host-certification",()=>({HostCertification:()=> <p>Live host certification</p>}));
afterEach(() => {cleanup(); state.hasScope=true; state.permissions=["operator:console","operator:program"]; state.tenant="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";});
it("opens shape review without mounting individual benchmark actions", () => {
 render(<OperatorRoute screen="benchmarks" />);
 expect(screen.getByText("Live certification shapes")).toBeInTheDocument();
 expect(screen.queryByText("Live benchmark review")).not.toBeInTheDocument();
 expect(screen.getByRole("link", {name:"Host certification"})).toHaveAttribute("href", "/operator/hosts");
 expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
});
it("waits for configured network without offering invented tenants", () => {
 state.tenant=null; render(<OperatorRoute screen="benchmarks" />);
 expect(screen.getByRole("status")).toBeInTheDocument();
 expect(screen.queryByText("Tenant A")).not.toBeInTheDocument();
});
it("does not expose simulated admin controls", () => {
 render(<OperatorRoute screen="subject" />);
 expect(screen.getByRole("heading", { name: "Subject console retired" })).toBeInTheDocument();
 expect(screen.queryByRole("button",{name:"Ban"})).not.toBeInTheDocument();
});
it("does not grant operator access to an ordinary admin role", () => {
 state.permissions=["admin"]; render(<OperatorRoute screen="benchmarks" />);
 expect(screen.getByRole("alert")).toHaveTextContent("does not have network administration access");
 expect(screen.queryByText("Live certification shapes")).not.toBeInTheDocument();
 expect(screen.queryByText("Live benchmark review")).not.toBeInTheDocument();
});

it("makes the host workflow discoverable from the admin overview",()=>{
 render(<OperatorRoute screen="home"/>);
 expect(screen.getByRole("link",{name:"View host certification"})).toHaveAttribute("href","/operator/hosts");
});
it("opens live host certification rather than the prototype",()=>{
 render(<OperatorRoute screen="hosts"/>);expect(screen.getByText("Live host certification")).toBeInTheDocument();
 expect(screen.getByRole("link", {name:"Hardware shapes"})).toHaveAttribute("href", "/operator/benchmarks");
});

it.each([
 ["audit", "Operator audit viewer retired"], ["directory", "Operator directory retired"],
 ["networks", "Network editor retired"], ["subject", "Subject console retired"], ["features", "Feature console retired"],
] as const)("recovers an authorized %s bookmark with an intentional destination", (route, title) => {
 render(<OperatorRoute screen={route} />);
 expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
 expect(screen.getByRole("link", { name: "Available administration tasks" })).toHaveAttribute("href", "/operator");
 expect(screen.queryByRole("button")).not.toBeInTheDocument();
 expect(screen.queryByText("Live host certification")).not.toBeInTheDocument();
});
it.each(["audit", "directory", "networks", "subject", "features", "plugin"] as const)("checks access before resolving a %s bookmark", route => {
 state.permissions = ["admin"];
 render(<OperatorRoute screen={route} pluginId="hypermesh.hosts" />);
 expect(screen.getByRole("alert")).toHaveTextContent("does not have network administration access");
 expect(screen.queryByRole("link", { name: "View host certification" })).not.toBeInTheDocument();
});
it("recovers unknown feature URLs without reflecting supplied identifiers", () => {
 render(<OperatorRoute screen="plugin" pluginId="private-resource-name" />);
 expect(screen.getByRole("heading", { name: "Feature page unavailable" })).toBeInTheDocument();
 expect(screen.queryByText(/private-resource-name/)).not.toBeInTheDocument();
});
it("connects a retired host feature bookmark to the supported host task", () => {
 render(<OperatorRoute screen="plugin" pluginId="hypermesh.hosts" />);
 expect(screen.getByRole("link", { name: "View host certification" })).toHaveAttribute("href", "/operator/hosts");
});

it("explains the authority required when the tenant session is unavailable", () => {
 state.hasScope=false;
 render(<OperatorRoute screen="benchmarks" />);
 expect(screen.getByRole("status")).toHaveTextContent("This tenant requires network administration access");
 expect(screen.queryByText("Live benchmark review")).not.toBeInTheDocument();
});
