import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserCrashProvider, BrowserCrashConsentPanel } from "./browser-crash-consent";
import { CRASH_NOTICE, CRASH_PURPOSE } from "@/lib/browser-crash-contract";
vi.mock("next-auth/react",()=>({useSession:()=>({status:"authenticated",data:{accountSubject:"account",accessToken:"session"}})}));
vi.mock("@/lib/tenant-context",()=>({useTenant:()=>({tenantId:"tenant"})}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
test("optional category starts off and withdrawal is explicit",async()=>{
 let enabled=false,revision=0;
 const fetcher=vi.fn().mockImplementation(async(_url,init)=>{
  const input=JSON.parse(init.body);if(input.action==="consent"){enabled=input.enabled;revision++;}
  return Response.json({scope:"a".repeat(64),enabled,revision,notice:CRASH_NOTICE,purpose:CRASH_PURPOSE});
 });vi.stubGlobal("fetch",fetcher);
 render(<BrowserCrashProvider><BrowserCrashConsentPanel/></BrowserCrashProvider>);
 const enable=screen.getByRole("button",{name:"Enable crash reports",exact:true});
 await waitFor(()=>expect(enable).toBeEnabled());expect(screen.getByRole("status")).toHaveTextContent("Crash reporting is off.");
 fireEvent.click(enable);await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Crash reporting is on."));
 fireEvent.click(screen.getByRole("button",{name:"Stop crash reports / retry withdrawal",exact:true}));
 expect(screen.getByRole("status")).toHaveTextContent("Crash reporting is off.");
 await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Crash reporting stopped."));
 expect(fetcher.mock.calls.every(([,init])=>!JSON.stringify(init).includes('machine'))).toBe(true);
});
