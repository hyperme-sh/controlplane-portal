import { afterEach, expect, it, vi } from "vitest";
import { verificationRequest } from "./verification";
const state = vi.hoisted(() => ({mode:"oidc",tokenKind:"tenant_session",accessToken:"tenant-token",tenantId:"tenant"}));
vi.mock("@/lib/edge-openapi", () => ({getEdgeAuthSnapshot:()=>({...state}),getGatewayBaseUrl:()=>"https://edge.test"}));
afterEach(()=>{vi.unstubAllGlobals();state.tenantId="tenant";state.tokenKind="tenant_session";});
it("forwards both credentials and idempotency without caching", async()=>{
 const fetch=vi.fn().mockResolvedValue({ok:true,json:async()=>({challenge_id:"id"})});vi.stubGlobal("fetch",fetch);
 await verificationRequest("original","challenges",{phone:"+12025550123"},"request-id");
 expect(fetch.mock.calls[0][1]).toMatchObject({cache:"no-store",redirect:"error",headers:{Authorization:"Bearer tenant-token","X-Auth-Session-Token":"original","X-Tenant-ID":"tenant","Idempotency-Key":"request-id"}});
});
it("rejects session changes during a request",async()=>{
 vi.stubGlobal("fetch",vi.fn().mockImplementation(async()=>{state.tenantId="other";return {ok:true,json:async()=>({decision:"allow"})};}));
 await expect(verificationRequest("original","onboarding")).rejects.toThrow("session changed");
});
it("refuses missing original credentials before network access",async()=>{
 const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
 await expect(verificationRequest(undefined,"onboarding")).rejects.toThrow("Sign in");expect(fetch).not.toHaveBeenCalled();
});
it("reports unavailable without accepting provider evidence",async()=>{
 vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:false,status:503}));
 await expect(verificationRequest("original","onboarding")).rejects.toThrow("unavailable");
});
