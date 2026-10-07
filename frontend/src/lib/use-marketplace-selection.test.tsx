import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TenantProvider, TENANT_STORAGE_KEY } from "./tenant-context";
import { useMarketplaceSelection } from "./use-marketplace-selection";
const read = vi.hoisted(() => vi.fn());
vi.mock("next-auth/react", () => ({useSession: () => ({status:"authenticated"})}));
vi.mock("./hypermesh-marketplace", () => ({getMarketplaceTenantId:read}));
function Selection() { const {tenantId,error}=useMarketplaceSelection(); return <p>{error ?? tenantId ?? "loading"}</p>; }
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
