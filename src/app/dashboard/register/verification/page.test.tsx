import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Page from "./page";
const request = vi.hoisted(()=>vi.fn());
vi.mock("next-auth/react",()=>({useSession:()=>({data:{accessToken:"original"}})}));
vi.mock("@/lib/tenant-context",()=>({useTenant:()=>({tenantId:"tenant"})}));
vi.mock("@/components/tenant-session-context",()=>({useTenantSession:()=>({accessToken:"tenant-token"})}));
vi.mock("@/lib/verification",()=>({verificationRequest:request}));
const required={purpose:"onboarding",policy_version:"onboarding-contact-v1",decision:"unavailable",email_status:"verified",phone_status:"required",phone_available:true,expires_at:Date.now()/1000+300};
beforeEach(()=>{request.mockReset();});
afterEach(cleanup);
it("completes the contact challenge before offering continuation",async()=>{
 request.mockResolvedValueOnce(required).mockResolvedValueOnce({challenge_id:"challenge"}).mockResolvedValueOnce({status:"verified"}).mockResolvedValueOnce({...required,decision:"allow",phone_status:"verified"});
 render(<Page/>);
 fireEvent.click(screen.getByText("Check verification status"));
 await screen.findByLabelText("Phone number with country code");
 expect(screen.queryByText("Continue to Hypermesh")).toBeNull();
 fireEvent.change(screen.getByLabelText("Phone number with country code"),{target:{value:"+12025550123"}});
 fireEvent.click(screen.getByText("Send code"));
 await screen.findByLabelText("Six-digit code");
 fireEvent.change(screen.getByLabelText("Six-digit code"),{target:{value:"123456"}});
 fireEvent.click(screen.getByText("Verify phone"));
 await screen.findByText("Continue to Hypermesh");
 expect(request.mock.calls[2]).toEqual(["original","challenges/challenge/complete",{code:"123456"}]);
});
it("does not offer sending when provider is disabled",async()=>{
 request.mockResolvedValue({...required,phone_available:false});render(<Page/>);
 fireEvent.click(screen.getByText("Check verification status"));
 await screen.findByText("Phone verification is currently unavailable.");
 expect(screen.queryByText("Send code")).toBeNull();
});
it("shows outage without presenting an accepted status",async()=>{
 request.mockRejectedValue(new Error("Verification is unavailable."));render(<Page/>);
 fireEvent.click(screen.getByText("Check verification status"));
 await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("unavailable"));
 expect(screen.queryByText("Continue to Hypermesh")).toBeNull();
});
