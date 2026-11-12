import { afterEach, expect, it, vi } from "vitest";
import { accountingClient, accountingOwnerRequest } from "./accounting-client";
import { setGatewayAuthSnapshot } from "./edge-openapi";
const tenant="00000000-0000-4000-8000-000000000001";
const org="00000000-0000-4000-8000-000000000002";
const auth={apiKey:null,mode:"oidc" as const, tokenKind:"tenant_session" as const, accessToken:"scoped-token",tenantId:tenant,organizationId:org};
afterEach(()=>{vi.unstubAllGlobals();setGatewayAuthSnapshot({mode:"oidc",tenantId:null,accessToken:null,apiKey:null,tokenKind:"none"});});
it("refuses a stale organization selection before forwarding any action",async()=>{
  setGatewayAuthSnapshot({...auth,organizationId:"other"});const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  await expect(accountingClient.capabilities(tenant,org)).rejects.toThrow("Select an authorized organization");
  await expect(accountingOwnerRequest({tenantId:tenant,organizationId:org},"https://owner.test","/action","POST",{})).rejects.toThrow("Select an authorized organization");
  expect(fetcher).not.toHaveBeenCalled();
});
it("forwards the scoped credential to the owner and refuses redirects",async()=>{
  setGatewayAuthSnapshot(auth);const fetcher=vi.fn(async()=>Response.json({allowed:true}));vi.stubGlobal("fetch",fetcher);
  await accountingOwnerRequest({tenantId:tenant,organizationId:org},"https://owner.test","/action","POST",{request_id:"retry-id"});
  const [,init]=fetcher.mock.calls[0] as unknown as [string,RequestInit];
  expect(init.redirect).toBe("error");expect(init.cache).toBe("no-store");
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer scoped-token");
  expect(new Headers(init.headers).get("X-Tenant-ID")).toBe(tenant);
});
it.each(["quota","owner"])("recovers a rejected current credential in the %s transport",async kind=>{
 setGatewayAuthSnapshot(auth);vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:401})));
 const refresh=vi.fn();window.addEventListener("portal:refresh-tenant",refresh);
 try {
  await expect(kind==="quota"?accountingClient.capabilities(tenant,org):accountingOwnerRequest({tenantId:tenant,organizationId:org},"https://owner.test","/action")).rejects.toThrow();
  expect(refresh).toHaveBeenCalledTimes(1);expect(refresh.mock.calls[0][0].detail).toEqual({tenantId:tenant,accessToken:auth.accessToken});
 }finally{window.removeEventListener("portal:refresh-tenant",refresh);}
});
it.each([{accessToken:"renewed"},{tenantId:"other"},{organizationId:"other"}])("does not renew a newer selection when an old request fails: %j",async change=>{
 setGatewayAuthSnapshot(auth);vi.stubGlobal("fetch",vi.fn(async()=>{setGatewayAuthSnapshot({...auth,...change});return new Response(null,{status:401});}));
 const refresh=vi.fn();window.addEventListener("portal:refresh-tenant",refresh);
 try{await expect(accountingClient.capabilities(tenant,org)).rejects.toThrow();expect(refresh).not.toHaveBeenCalled();}
 finally{window.removeEventListener("portal:refresh-tenant",refresh);}
});
