import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SignOutPage from "./page";
const mocks=vi.hoisted(()=>({signOut:vi.fn(),clear:vi.fn(),select:vi.fn()}));
vi.mock("next-auth/react",()=>({signOut:mocks.signOut}));
vi.mock("@tanstack/react-query",()=>({useQueryClient:()=>({clear:mocks.clear})}));
vi.mock("@/lib/tenant-context",()=>({useTenant:()=>({setTenantId:mocks.select})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
it("clears the portal session and account state without returning to a protected route",async()=>{
 mocks.signOut.mockResolvedValue({});
 render(<SignOutPage/>);
 await screen.findByText("You’re signed out");
 expect(mocks.signOut).toHaveBeenCalledWith({redirect:false});
 expect(mocks.select).toHaveBeenCalledWith(null);
 expect(mocks.clear).toHaveBeenCalledTimes(1);
 expect(screen.getByRole("link",{name:"Sign in"})).toHaveAttribute("href","/login");
});
it("does not claim logout succeeded when the request fails",async()=>{
 mocks.signOut.mockRejectedValue(new Error("offline"));
 render(<SignOutPage/>);
 await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("could not complete"));
 expect(mocks.clear).not.toHaveBeenCalled();
 expect(screen.queryByText("You’re signed out")).not.toBeInTheDocument();
});
