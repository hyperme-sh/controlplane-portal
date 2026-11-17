import { expect, test, vi } from "vitest";
import { BrowserCrashClient, installConsentedCrashListeners } from "./browser-crash-client";
import { CRASH_NOTICE, CRASH_PURPOSE } from "./browser-crash-contract";
const consent=(enabled=false,revision=0)=>({scope:"a".repeat(64),enabled,revision,notice:CRASH_NOTICE,purpose:CRASH_PURPOSE});
test("capture is off before synchronized consent and after refusal",async()=>{
 const transport=vi.fn().mockResolvedValue(consent());const client=new BrowserCrashClient(transport,()=>{});
 await client.capture("render-error");expect(transport).not.toHaveBeenCalled();await client.load();await client.capture("render-error");expect(transport).toHaveBeenCalledTimes(1);
});
test("withdrawal stops immediately and failed synchronization never reenables",async()=>{
 const transport=vi.fn().mockResolvedValue(consent(true,1));const client=new BrowserCrashClient(transport,()=>{});await client.load();
 transport.mockRejectedValue(Error("private"));const stopping=client.setConsent(false);expect(client.view.enabled).toBe(false);await stopping;
 await client.capture("render-error");expect(client.view.message).toContain("unconfirmed");expect(transport).toHaveBeenCalledTimes(2);
});
test("late load cannot override withdrawal",async()=>{
 let resolve!:(v:unknown)=>void;const transport=vi.fn().mockImplementationOnce(()=>new Promise(r=>resolve=r)).mockResolvedValue(consent(false,2));
 const client=new BrowserCrashClient(transport,()=>{});const load=client.load();await client.setConsent(false);resolve(consent(true,1));await load;expect(client.view.enabled).toBe(false);
});
test("scope change blocks old session before effect cleanup",async()=>{
 let current=true;const transport=vi.fn().mockResolvedValue(consent(true,1));const client=new BrowserCrashClient(transport,()=>{},()=>current);await client.load();current=false;
 await client.capture("render-error");await client.setConsent(true);expect(transport).toHaveBeenCalledTimes(1);
});
test("unknown send stops capture with no retry",async()=>{
 const transport=vi.fn().mockResolvedValueOnce(consent(true,1)).mockResolvedValue({state:"unknown"});const client=new BrowserCrashClient(transport,()=>{});await client.load();
 await client.capture("render-error");await client.capture("render-error");expect(transport).toHaveBeenCalledTimes(2);expect(client.view.enabled).toBe(false);
});
test("listeners project fixed kinds without reading raw exception fields",async()=>{
 const transport=vi.fn().mockResolvedValueOnce(consent(true,1)).mockResolvedValue({state:"submitted"});const client=new BrowserCrashClient(transport,()=>{});await client.load();
 const remove=installConsentedCrashListeners(client);const event=new Event("error");Object.defineProperty(event,"error",{get(){throw Error("must not read");}});
 window.dispatchEvent(event);await Promise.resolve();expect(transport.mock.calls[1][0]).toEqual({action:"report",scope:"a".repeat(64),consent_revision:1,kind:"unhandled-error"});
 remove();client.dispose();window.dispatchEvent(new Event("error"));expect(transport).toHaveBeenCalledTimes(2);
});
test("local refusal survives availability refresh",async()=>{
 const transport=vi.fn().mockResolvedValue(consent(true,1));const client=new BrowserCrashClient(transport,()=>{});await client.load();
 transport.mockRejectedValueOnce(Error());await client.setConsent(false);await client.load();expect(client.view.enabled).toBe(false);
});
test("late failed send cannot alter a newer consent load",async()=>{
 let reject!:(v:unknown)=>void;const transport=vi.fn().mockResolvedValueOnce(consent(true,1)).mockImplementationOnce(()=>new Promise((_,r)=>reject=r)).mockResolvedValue(consent(true,2));
 const client=new BrowserCrashClient(transport,()=>{});await client.load();const send=client.capture("render-error");await client.load();reject(Error());await send;expect(client.view.enabled).toBe(true);expect(client.view.consent?.revision).toBe(2);
});

test("unconfirmed withdrawal survives client replacement",async()=>{
 let stopped=false;const refusal={read:()=>stopped,write:(value:boolean)=>{stopped=value;}};
 const transport=vi.fn().mockResolvedValue(consent(true,1));
 const first=new BrowserCrashClient(transport,()=>{},()=>true,refusal);await first.load();
 transport.mockRejectedValueOnce(Error());await first.setConsent(false);first.dispose();
 const second=new BrowserCrashClient(transport,()=>{},()=>true,refusal);await second.load();expect(second.view.enabled).toBe(false);
 await second.capture("render-error");expect(stopped).toBe(true);
});
test("unavailable local refusal storage cannot enable collection",async()=>{
 const transport=vi.fn().mockResolvedValueOnce(consent()).mockResolvedValueOnce(consent(true,1));
 const client=new BrowserCrashClient(transport,()=>{},()=>true,{read:()=>{throw Error();},write:()=>{throw Error();}});
 await client.setConsent(true);expect(client.view.enabled).toBe(false);
});

test("cross-tab refusal settles a cancelled load and permits later explicit opt-in",async()=>{
 let stopped=false,resolve!:(v:unknown)=>void;
 const transport=vi.fn().mockImplementationOnce(()=>new Promise(r=>resolve=r)).mockResolvedValue(consent(false,2));
 const client=new BrowserCrashClient(transport,()=>{},()=>true,{read:()=>stopped,write:value=>{stopped=value;}});
 const initial=client.load();stopped=true;client.synchronizeLocalRefusal();
 await vi.waitFor(()=>expect(client.view.busy).toBe(false));expect(client.view.consent?.revision).toBe(2);expect(client.view.enabled).toBe(false);
 resolve(consent(true,1));await initial;expect(client.view.enabled).toBe(false);
 transport.mockResolvedValueOnce(consent(false,2)).mockResolvedValueOnce(consent(true,3));
 await client.setConsent(true);expect(client.view.enabled).toBe(true);expect(stopped).toBe(false);
});
