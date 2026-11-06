import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Page from "./page";
const request = vi.hoisted(()=>vi.fn());
const scope = vi.hoisted(()=>({tenantId:"tenant"}));
vi.mock("next-auth/react",()=>({useSession:()=>({data:{accessToken:"original"}})}));
vi.mock("@/lib/tenant-context",()=>({useTenant:()=>scope}));
vi.mock("@/components/tenant-session-context",()=>({useTenantSession:()=>({accessToken:"tenant-token"})}));
vi.mock("@/lib/verification",()=>({verificationRequest:request}));
const required={purpose:"onboarding",policy_version:"onboarding-contact-v1",decision:"unavailable",email_status:"verified",phone_status:"required",phone_available:true,expires_at:Date.now()/1000+300};
beforeEach(()=>{request.mockReset();scope.tenantId="tenant";});
afterEach(()=>{cleanup();vi.useRealTimers();});
it("completes the contact challenge before offering continuation",async()=>{
 request.mockResolvedValueOnce(required).mockResolvedValueOnce({challenge_id:"challenge",expires_at:Math.floor(Date.now()/1000)+600}).mockResolvedValueOnce({status:"verified"}).mockResolvedValueOnce({...required,decision:"allow",phone_status:"verified"});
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
it("removes previous continuation when a refresh fails",async()=>{
 request.mockResolvedValueOnce({...required,decision:"allow",phone_status:"verified"}).mockRejectedValueOnce(new Error("Verification unavailable."));
 render(<Page/>);
 fireEvent.click(screen.getByText("Check verification status"));
 await screen.findByText("Continue to Hypermesh");
 fireEvent.click(screen.getByText("Check verification status"));
 await screen.findByRole("alert");
 expect(screen.queryByText("Continue to Hypermesh")).toBeNull();
});


it("expires an accepted assessment without another request",async()=>{
 vi.useFakeTimers();
 request.mockResolvedValue({...required,decision:"allow",phone_status:"verified",expires_at:Math.floor(Date.now()/1000)+300});
 render(<Page/>);
 await act(async()=>{fireEvent.click(screen.getByText("Check verification status"));});
 expect(screen.queryByText("Continue to Hypermesh")).not.toBeNull();
 await act(async()=>{vi.advanceTimersByTime(300001);});
 expect(screen.queryByText("Continue to Hypermesh")).toBeNull();
 expect(screen.getByRole("alert").textContent).toContain("expired");
});

async function startChallenge() {
 request.mockResolvedValueOnce({...required,expires_at:Math.floor(Date.now()/1000)+300})
   .mockResolvedValueOnce({challenge_id:"challenge",expires_at:Math.floor(Date.now()/1000)+600});
 const view=render(<Page/>);
 await act(async()=>{fireEvent.click(screen.getByText("Check verification status"));});
 fireEvent.change(screen.getByLabelText("Phone number with country code"),{target:{value:"+12025550123"}});
 await act(async()=>{fireEvent.click(screen.getByText("Send code"));});
 return view;
}
it("expires the phone challenge without submitting a consumed or stale code",async()=>{
 vi.useFakeTimers();
 await startChallenge();
 expect(screen.queryByLabelText("Six-digit code")).not.toBeNull();
 await act(async()=>{vi.advanceTimersByTime(600001);});
 expect(screen.queryByLabelText("Six-digit code")).toBeNull();
 expect(screen.getByRole("alert").textContent).toContain("code expired");
 expect(request).toHaveBeenCalledTimes(2);
});
it("clears a consumed code even when the follow-up assessment is unavailable",async()=>{
 await startChallenge();
 request.mockResolvedValueOnce({status:"verified"}).mockRejectedValueOnce(new Error("Verification unavailable."));
 fireEvent.change(screen.getByLabelText("Six-digit code"),{target:{value:"123456"}});
 await act(async()=>{fireEvent.click(screen.getByText("Verify phone"));});
 expect(screen.queryByLabelText("Six-digit code")).toBeNull();
 expect(screen.getByRole("alert").textContent).toContain("unavailable");
});
it.each(["tenant", "unmount"])("does not assess after %s changes during code completion",async change=>{
 const view=await startChallenge();
 let finish!: (value: unknown)=>void;
 request.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 fireEvent.change(screen.getByLabelText("Six-digit code"),{target:{value:"123456"}});
 fireEvent.click(screen.getByText("Verify phone"));
 if(change==="tenant") { scope.tenantId="other";view.rerender(<Page/>); } else view.unmount();
 await act(async()=>{finish({status:"verified"});});
 expect(request).toHaveBeenCalledTimes(3);
 expect(screen.queryByText("Continue to Hypermesh")).toBeNull();
});
