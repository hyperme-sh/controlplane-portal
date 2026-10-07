import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SignOutPage from "./page";
const mocks=vi.hoisted(()=>({signOut:vi.fn(),clear:vi.fn(),select:vi.fn(),navigate:vi.fn()}));
vi.mock("next-auth/react",()=>({signOut:mocks.signOut}));
vi.mock("@tanstack/react-query",()=>({useQueryClient:()=>({clear:mocks.clear})}));
vi.mock("@/lib/tenant-context",()=>({useTenant:()=>({setTenantId:mocks.select})}));
afterEach(()=>{cleanup();vi.clearAllMocks();vi.unstubAllGlobals();});
it("clears the portal session and account state before navigating to Keycloak logout",async()=>{
 mocks.signOut.mockResolvedValue({});
 vi.stubGlobal("location", {assign:mocks.navigate});
 render(<SignOutPage/>);
 await waitFor(()=>expect(mocks.navigate).toHaveBeenCalledWith("/signout/keycloak"));
 expect(mocks.signOut).toHaveBeenCalledWith({redirect:false});
 expect(mocks.select).toHaveBeenCalledWith(null);
 expect(mocks.clear).toHaveBeenCalledTimes(1);
 expect(screen.queryByText("You’re signed out")).not.toBeInTheDocument();
});
it("does not claim logout succeeded when the request fails",async()=>{
 mocks.signOut.mockRejectedValue(new Error("offline"));
 vi.stubGlobal("location", {assign:mocks.navigate});
 render(<SignOutPage/>);
 await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("could not complete"));
 expect(mocks.clear).not.toHaveBeenCalled();
 expect(screen.queryByText("You’re signed out")).not.toBeInTheDocument();
});
