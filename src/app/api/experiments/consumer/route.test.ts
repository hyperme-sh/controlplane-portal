// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const state=vi.hoisted(()=>({authCalls:0,readOnly:false,session:{accountSubject:"verified-account"},consumer:vi.fn()}));
vi.mock("@/lib/experiment-consumer",()=>({createPortalExperimentConsumer:()=>({handle:state.consumer})}));
vi.mock("@/auth",()=>({auth:(handler:(request:NextRequest&{auth:typeof state.session})=>Promise<Response>)=>async(request:NextRequest)=>{
  state.authCalls++;if(state.readOnly)(await import("@/lib/session-cookie-policy")).markSessionCookieReadOnly();
  const response=await handler(Object.assign(request,{auth:state.session}));
  response.headers.append("set-cookie","__Secure-authjs.session-token=renewed; Path=/; Secure; HttpOnly");return response;
}}));
import { POST } from "./route";
beforeEach(()=>{state.authCalls=0;state.readOnly=false;state.consumer.mockReset().mockResolvedValue(Response.json({variant:"control"}));vi.stubEnv("PORTAL_EXPERIMENT_ORIGIN","https://portal.example.test");});
afterEach(()=>vi.unstubAllEnvs());
const request=(origin="https://portal.example.test")=>new NextRequest("https://portal.example.test/api/experiments/consumer",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({action:"status",tenant:null})});
it("passes the verified server session and preserves native cookie renewal",async()=>{
  const response=await POST(request());expect(response.status).toBe(200);expect(state.consumer.mock.calls[0][1]).toBe(state.session);expect(response.headers.getSetCookie()).toHaveLength(1);
});
it("preserves read-only session policy",async()=>{state.readOnly=true;expect((await POST(request())).headers.getSetCookie()).toEqual([]);});
it("refuses cross-origin before authentication or consumer work",async()=>{expect((await POST(request("https://foreign.example.test"))).status).toBe(403);expect(state.authCalls).toBe(0);expect(state.consumer).not.toHaveBeenCalled();});
