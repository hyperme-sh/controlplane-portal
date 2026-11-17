import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import { browserCrashRequest } from "./browser-crash-server";
import { CRASH_NOTICE, CRASH_PURPOSE } from "./browser-crash-contract";
const tenant="11111111-1111-4111-8111-111111111111", subject="22222222-2222-4222-8222-222222222222", device="33333333-3333-4333-8333-333333333333";
const issuer="https://identity.example";
const claims=()=>({iss:issuer,sub:subject,tenant_id:tenant,exp:Math.floor(Date.now()/1000)+600});
const session=(change={})=>({accountSubject:subject,accessToken:`a.${Buffer.from(JSON.stringify({...claims(),...change})).toString("base64url")}.b`});
const request=(body:unknown,headers={})=>new Request("https://portal.example/api/diagnostics/browser-crashes",{method:"POST",headers:{origin:"https://portal.example","content-type":"application/json","x-tenant-id":tenant,...headers},body:JSON.stringify(body)});
const grant="hm_web_crash_YQ."+"a".repeat(64);
const consent={enabled:false,revision:0,notice:CRASH_NOTICE,purpose:CRASH_PURPOSE};
let fetcher:ReturnType<typeof vi.fn<typeof fetch>>;
beforeEach(()=>{
  vi.stubEnv("PORTAL_BROWSER_CRASH_ENABLED","true");vi.stubEnv("AUTH_URL","https://portal.example");vi.stubEnv("AUTH_KEYCLOAK_ISSUER",issuer);
  vi.stubEnv("PORTAL_CRASH_PLANE_ORIGIN","https://plane.example");vi.stubEnv("PORTAL_CRASH_BROKER_ORIGIN","https://broker.example:8445");
  vi.stubEnv("PORTAL_CRASH_DEVICE_ID",device);vi.stubEnv("PORTAL_CRASH_MACHINE_TOKEN","hm_msi_PRIVATE");
  fetcher=vi.fn<typeof fetch>().mockImplementation(async(input)=>Response.json(new URL(input as string).hostname==="plane.example"?{version:1,grant}:consent));
});
afterEach(()=>vi.unstubAllEnvs());
async function read(){return (await browserCrashRequest(request({action:"read"}),session(),fetcher)).json();}
test("machine credential goes only to Plane and exact command grant only to broker",async()=>{
  const data=await read();expect(data.scope).toMatch(/^[a-f0-9]{64}$/);expect(data.enabled).toBe(false);
  const first=fetcher.mock.calls[0],second=fetcher.mock.calls[1];
  expect(new URL(first[0] as string).pathname).toBe("/api/v1/hypermesh/agent/crashes/browser-grant");
  expect(new Headers(first[1]?.headers).get("Authorization")).toBe("Bearer hm_msi_PRIVATE");
  expect(new Headers(second[1]?.headers).get("Authorization")).toBe("Bearer "+grant);
  const binding=JSON.parse(String(first[1]?.body));expect(binding.subject).toBe(subject);expect(binding.device_id).toBe(device);
  expect(binding.command_sha256).toBe(createHash("sha256").update(String(second[1]?.body)).digest("hex"));
  expect(JSON.stringify(data)).not.toContain("PRIVATE");expect(JSON.stringify(data)).not.toContain(grant);
});
test.each([{iss:"https://foreign.example"},{sub:device},{tenant_id:device},{exp:0},{tenant_id:undefined}])("invalid authenticated scope refuses before upstream %j",async(change)=>{
  expect((await browserCrashRequest(request({action:"read"}),session(change),fetcher)).status).toBe(403);expect(fetcher).not.toHaveBeenCalled();
});
test("disabled collection and absent session fail closed",async()=>{
  expect((await browserCrashRequest(request({action:"read"}),null,fetcher)).status).toBe(401);
  vi.stubEnv("PORTAL_BROWSER_CRASH_ENABLED","false");expect((await browserCrashRequest(request({action:"read"}),session(),fetcher)).status).toBe(503);expect(fetcher).not.toHaveBeenCalled();
});
test.each([{tenant_id:tenant},{message:"PRIVATE-PROMPT"},{subject},{device_id:device}])("browser authority and free text are rejected %j",async(extra)=>{
  expect((await browserCrashRequest(request({action:"read",...extra}),session(),fetcher)).ok).toBe(false);expect(fetcher).not.toHaveBeenCalled();
});
test("scope mismatch and foreign origin cannot write",async()=>{
  expect((await browserCrashRequest(request({action:"consent",scope:"0".repeat(64),enabled:true,expected_revision:0}),session(),fetcher)).status).toBe(409);
  expect((await browserCrashRequest(request({action:"read"},{origin:"https://foreign.example"}),session(),fetcher)).status).toBe(403);expect(fetcher).not.toHaveBeenCalled();
});
test("report uses only fixed category with server-created event identity and timestamp",async()=>{
  const {scope}=await read();fetcher.mockClear();
  fetcher.mockImplementation(async(input)=>Response.json(new URL(input as string).hostname==="plane.example"?{version:1,grant}:{state:"submitted"}));
  const response=await browserCrashRequest(request({action:"report",scope,consent_revision:1,kind:"render-error"}),session(),fetcher);
  const output=await response.json();expect(output.state).toBe("submitted");expect(output.event_id).toMatch(/^[a-f0-9]{32}$/);
  const command=JSON.parse(String(fetcher.mock.calls[1][1]?.body));expect(command.event_id).toBe(output.event_id);expect(command.captured_at).toMatch(/Z$/);
  expect(Object.keys(command).sort()).toEqual(["action","captured_at","consent_revision","event_id","kind"]);
});
test("failed grants and malformed replies never leak upstream text",async()=>{
  fetcher.mockResolvedValue(Response.json({error:"PRIVATE-ERROR"},{status:500}));
  const response=await browserCrashRequest(request({action:"read"}),session(),fetcher);
  expect(response.status).toBe(503);expect(await response.text()).not.toContain("PRIVATE-ERROR");expect(fetcher).toHaveBeenCalledTimes(1);
});

test("aborting while grant is pending cannot forward to broker",async()=>{
 const controller=new AbortController();let resolve!:(response:Response)=>void;
 fetcher.mockImplementation(()=>new Promise(r=>resolve=r));
 const input=new Request(request({action:"read"}),{signal:controller.signal});
 const pending=browserCrashRequest(input,session(),fetcher);
 await vi.waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));
 controller.abort();resolve(Response.json({version:1,grant}));
 expect((await pending).status).toBe(503);expect(fetcher).toHaveBeenCalledTimes(1);
 expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
});
