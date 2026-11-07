import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OperatorRoute } from "./operator-route";
const state = vi.hoisted(() => ({ permissions: ["operator:console", "operator:program"], tenant: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" as string | null }));
vi.mock("next-auth/react", () => ({ useSession: () => ({status: "authenticated"}) }));
vi.mock("@/lib/use-marketplace-selection", () => ({useMarketplaceSelection: () => ({tenantId:state.tenant,error:null,ready:true})}));
vi.mock("@/components/tenant-session-context", () => ({useTenantSession: () => ({
 switching:false,switchError:null,tokenKind:"tenant_session",
 accessToken:"h."+btoa(JSON.stringify({permissions:state.permissions}))+".s",
})}));
vi.mock("@/app/operator/benchmarks/benchmark-review", () => ({BenchmarkReview: () => <p>Live benchmark review</p>}));
vi.mock("@/app/operator/hosts/host-certification",()=>({HostCertification:()=> <p>Live host certification</p>}));
afterEach(() => {cleanup(); state.permissions=["operator:console","operator:program"]; state.tenant="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";});
it("opens live benchmark review without a stub picker", () => {
 render(<OperatorRoute screen="benchmarks" />);
 expect(screen.getByText("Live benchmark review")).toBeInTheDocument();
 expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
});
it("waits for configured network without offering invented tenants", () => {
 state.tenant=null; render(<OperatorRoute screen="benchmarks" />);
 expect(screen.getByRole("status")).toBeInTheDocument();
 expect(screen.queryByText("Tenant A")).not.toBeInTheDocument();
});
it("does not expose simulated admin controls", () => {
 render(<OperatorRoute screen="subject" />);
 expect(screen.getByText(/not available yet/)).toBeInTheDocument();
 expect(screen.queryByRole("button",{name:"Ban"})).not.toBeInTheDocument();
});
it("does not grant operator access to an ordinary admin role", () => {
 state.permissions=["admin"]; render(<OperatorRoute screen="benchmarks" />);
 expect(screen.getByRole("alert")).toHaveTextContent("does not have network administration access");
 expect(screen.queryByText("Live benchmark review")).not.toBeInTheDocument();
});

it("makes the host workflow discoverable from the admin overview",()=>{
 render(<OperatorRoute screen="home"/>);
 expect(screen.getByRole("link",{name:"Manage host certification"})).toHaveAttribute("href","/operator/hosts");
});
it("opens live host certification rather than the prototype",()=>{
 render(<OperatorRoute screen="hosts"/>);expect(screen.getByText("Live host certification")).toBeInTheDocument();
});
