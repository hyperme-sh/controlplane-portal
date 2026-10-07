import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TenantProvider, TENANT_STORAGE_KEY } from "./tenant-context";
import { useMarketplaceSelection } from "./use-marketplace-selection";
const read = vi.hoisted(() => vi.fn());
vi.mock("next-auth/react", () => ({useSession: () => ({status:"authenticated"})}));
vi.mock("./hypermesh-marketplace", () => ({getMarketplaceTenantId:read}));
function Selection({operator=false}: {operator?:boolean}) { const {tenantId,error,ready}=useMarketplaceSelection(operator); return <p>{error ?? (ready ? tenantId : null) ?? "loading"}</p>; }
beforeEach(() => localStorage.clear());
afterEach(() => {cleanup();localStorage.clear();read.mockReset();});
it("replaces a stored stub with the deployed marketplace", async () => {
 localStorage.setItem(TENANT_STORAGE_KEY,"tenant-a");
 const id="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
 read.mockResolvedValue(id);
 render(<TenantProvider><Selection /></TenantProvider>);
 await screen.findByText(id);
 expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBe(id);
});
it("does not invent a tenant when configuration fails", async () => {
 read.mockRejectedValue(new Error("offline"));
 render(<TenantProvider><Selection /></TenantProvider>);
 await waitFor(() => expect(screen.getByText(/could not be loaded/)).toBeInTheDocument());
 expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBeNull();
});

it("switches an operator from another valid saved tenant to the configured network", async () => {
 localStorage.setItem(TENANT_STORAGE_KEY,"bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee");
 const id="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
 let resolve!: (id:string) => void;
 read.mockImplementation(() => new Promise<string>(done => {resolve=done;}));
 render(<TenantProvider><Selection operator /></TenantProvider>);
 expect(screen.getByText("loading")).toBeInTheDocument();
 resolve(id);
 await screen.findByText(id);
 expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBe(id);
});
it("preserves a dashboard's valid tenant selection", () => {
 const id="bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee";
 localStorage.setItem(TENANT_STORAGE_KEY,id);
 read.mockResolvedValue("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee");
 render(<TenantProvider><Selection /></TenantProvider>);
 expect(screen.getByText(id)).toBeInTheDocument();
 expect(localStorage.getItem(TENANT_STORAGE_KEY)).toBe(id);
});
