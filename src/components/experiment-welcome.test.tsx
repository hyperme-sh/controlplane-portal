import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ExperimentWelcome } from "./experiment-welcome";
const state=vi.hoisted(()=>({tenant:"tenant-a",status:"authenticated",subject:"account-a",initialized:true}));
vi.mock("next-auth/react",()=>({useSession:()=>({status:state.status,data:{accountSubject:state.subject}})}));
vi.mock("@/lib/tenant-context",()=>({useTenant:()=>({tenantId:state.tenant,initialized:state.initialized})}));
let visible: (entries: {isIntersecting:boolean;intersectionRatio:number}[])=>void;
let calls: Record<string,unknown>[];
let enabled: boolean, consented: boolean;
beforeEach(()=>{
  vi.useFakeTimers();state.initialized=true;state.tenant="tenant-a";state.status="authenticated";state.subject="account-a";calls=[];enabled=true;consented=true;
  Object.defineProperty(document,"visibilityState",{value:"visible",configurable:true});
  vi.stubGlobal("IntersectionObserver",class {constructor(callback:typeof visible){visible=callback;} observe(){} disconnect(){}});
  vi.stubGlobal("fetch",vi.fn(async (_url:string,init:RequestInit)=>{
    const body=JSON.parse(String(init.body));calls.push(body);
    if(body.action==="status") return Response.json({enabled,consented});
    if(body.action==="evaluate") return Response.json({tenant:body.tenant,variant:"welcome",cohort:"cohort",display:"signed-display",expiresAt:Date.now()/1000+5});
    if(body.action==="consent"){consented=body.allowed;return Response.json({consented});}
    return Response.json({accepted:true});
  }));
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();});
it("reports only a visible displayed heading and clears treatment at expiry",async()=>{
  render(<ExperimentWelcome dashboard/>);await act(()=>vi.advanceTimersByTimeAsync(1));
  expect(screen.getByRole("heading").textContent).toBe("Welcome to your workspace");
  expect(calls.filter(c=>c.action==="exposure")).toHaveLength(0);
  await act(async()=>visible([{isIntersecting:true,intersectionRatio:0.01}]));
  expect(calls.filter(c=>c.action==="exposure")).toHaveLength(0);
  await act(async()=>visible([{isIntersecting:true,intersectionRatio:0.5}]));
  expect(calls.filter(c=>c.action==="exposure")).toHaveLength(1);
  expect(calls.filter(c=>c.action==="conversion")).toHaveLength(1);
  await act(()=>vi.advanceTimersByTimeAsync(5000));
  expect(screen.getByRole("heading").textContent).toBe("Your workspace");
});
it("clears cached display immediately on tenant switch and obtains the new scope",async()=>{
  const view=render(<ExperimentWelcome dashboard/>);await act(()=>vi.advanceTimersByTimeAsync(1));
  state.tenant="tenant-b";view.rerender(<ExperimentWelcome dashboard/>);
  expect(screen.getByRole("heading").textContent).toBe("Your workspace");
  await act(()=>vi.advanceTimersByTimeAsync(1));
  expect(calls.filter(c=>c.action==="evaluate").map(c=>c.tenant)).toEqual(["tenant-a","tenant-b"]);
});
it("keeps withdrawal usable when the feature is disabled",async()=>{
  enabled=false;render(<ExperimentWelcome/>);await act(()=>vi.advanceTimersByTimeAsync(1));
  fireEvent.click(screen.getByRole("button",{name:/Turn off page experiments/}));await act(()=>vi.advanceTimersByTimeAsync(1));
  expect(calls).toContainEqual({action:"consent",tenant:"tenant-a",allowed:false});
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("discards the displayed account immediately when the native subject changes",async()=>{
  const view=render(<ExperimentWelcome dashboard/>);await act(()=>vi.advanceTimersByTimeAsync(1));
  expect(screen.getByRole("heading").textContent).toBe("Welcome to your workspace");
  state.subject="account-b";view.rerender(<ExperimentWelcome dashboard/>);
  expect(screen.getByRole("heading").textContent).toBe("Your workspace");
  await act(()=>vi.advanceTimersByTimeAsync(1));
  expect(calls.filter(c=>c.action==="evaluate")).toHaveLength(2);
});

it("does not select an anonymous scope before session and tenant initialization",async()=>{
  state.status="loading";state.initialized=false;
  const view=render(<ExperimentWelcome/>);await act(()=>vi.advanceTimersByTimeAsync(1));
  expect(calls).toEqual([]);
  state.status="authenticated";view.rerender(<ExperimentWelcome/>);
  await act(()=>vi.advanceTimersByTimeAsync(1));expect(calls).toEqual([]);
  state.initialized=true;view.rerender(<ExperimentWelcome/>);
  await act(()=>vi.advanceTimersByTimeAsync(1));
  expect(calls[0]).toEqual({action:"status",tenant:"tenant-a"});
});
