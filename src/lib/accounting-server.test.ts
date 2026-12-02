import { afterEach, expect, it, vi } from "vitest";
import { accountingRead } from "./accounting-server";
const tenant = "00000000-0000-4000-8000-000000000001";
const org = "00000000-0000-4000-8000-000000000002";
const session = {accountSubject:"actor",accessToken:"oidc"};
function request() { return new Request("https://portal.test/api/accounting",{method:"POST",headers:{Authorization:"Bearer tenant-session"},body:JSON.stringify({tenant_id:tenant,organization_id:org,operation:"capabilities"})}); }
function setup() {
  vi.stubEnv("NEXT_PUBLIC_USER_SERVICE_URL","https://user.test");
  vi.stubEnv("PORTAL_ACCOUNTING_ENABLED","true");vi.stubEnv("PORTAL_ACCOUNTING_URL","https://accounting.test");vi.stubEnv("PORTAL_ACCOUNTING_TOKEN","server-only");
}
afterEach(() => vi.unstubAllEnvs());
it("refuses unauthenticated direct access before upstream calls", async () => {
  setup();const fetcher=vi.fn();expect((await accountingRead(request(),null,fetcher)).status).toBe(401);expect(fetcher).not.toHaveBeenCalled();
});
it("refuses revoked organization access without using service credentials", async () => {
  setup();const fetcher=vi.fn(async(_url: RequestInfo | URL, _init?: RequestInit)=>new Response(null,{status:403}));
  expect((await accountingRead(request(),session,fetcher)).status).toBe(403);expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0]?.[1]).toMatchObject({headers:{Authorization:"Bearer tenant-session"}});
});
it("binds authority response to actor, organization and request before forwarding", async () => {
  setup();const fetcher=vi.fn(async(_url: RequestInfo | URL,init?: RequestInit)=> {
    const body=JSON.parse(String(init?.body));return Response.json({...body,subject:"other"});
  });
  expect((await accountingRead(request(),session,fetcher)).status).toBe(403);expect(fetcher).toHaveBeenCalledTimes(1);
});
it("keeps upstream errors private", async () => {
  setup();const fetcher=vi.fn(async()=>{throw new Error("private service token");});
  const response=await accountingRead(request(),session,fetcher);expect(response.status).toBe(503);expect(await response.text()).not.toContain("private service token");
});

function authorizedFetcher(result: unknown, override: Record<string, unknown> = {}) {
  return vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (body.request_id) return Response.json({...body, subject:session.accountSubject, observed_at:new Date().toISOString(), ...override});
    return typeof result === "string" ? new Response(result) : Response.json(result);
  });
}
const scope = {tenant_id:tenant, subject_id:"org:"+org};
it("uses fresh organization authority and keeps the accounting credential server-side", async () => {
  setup();
  const fetcher=authorizedFetcher({scope, units:["tokens"], operations:["balance"], hosted_module:"https://untrusted.test"});
  const response=await accountingRead(request(),session,fetcher);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.json()).toEqual({scope, units:["tokens"], operations:["balance"], checkout:false, reference_entitlements:false});
  expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({Authorization:"Bearer tenant-session"});
  expect(new Headers(fetcher.mock.calls[1]?.[1]?.headers).get("Authorization")).toBe("Bearer server-only");
  expect(new Headers(fetcher.mock.calls[1]?.[1]?.headers).has("X-Portal-Accounting-Token")).toBe(false);
  expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toEqual({scope});
  expect(fetcher.mock.calls.every(call=>call[1]?.redirect==="error")).toBe(true);
});
it("forwards the User-verified caller and the separate Portal credential to private Payment", async () => {
  setup();
  vi.stubEnv("PORTAL_ACCOUNTING_AUTHORITY", "payment-user");
  const origin = "https://pano-payment-prod.internal.example.eastus2.azurecontainerapps.io";
  const token = "portal-payment-accounting-contract-token";
  vi.stubEnv("PORTAL_ACCOUNTING_URL", origin);
  vi.stubEnv("PORTAL_ACCOUNTING_TOKEN", token);
  const fetcher = authorizedFetcher({scope, units:["tokens"], operations:["balance"]});
  expect((await accountingRead(request(), session, fetcher)).status).toBe(200);
  const userHeaders = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
  const [target, paymentRequest] = fetcher.mock.calls[1] ?? [];
  const paymentHeaders = new Headers(paymentRequest?.headers);
  expect(userHeaders.has("X-Portal-Accounting-Token")).toBe(false);
  expect(target).toBe(origin + "/api/v1/accounting/capabilities");
  expect(paymentHeaders.get("Authorization")).toBe("Bearer tenant-session");
  expect(paymentHeaders.get("X-Portal-Accounting-Token")).toBe(token);
  expect(paymentRequest?.redirect).toBe("error");
});
it("refuses to send a caller bearer to an unbound accounting host", async () => {
  setup();
  vi.stubEnv("PORTAL_ACCOUNTING_AUTHORITY", "payment-user");
  vi.stubEnv("PORTAL_ACCOUNTING_TOKEN", "portal-payment-accounting-contract-token");
  const fetcher = authorizedFetcher({scope, units:["tokens"], operations:["balance"]});
  expect((await accountingRead(request(), session, fetcher)).status).toBe(503);
  expect(fetcher).not.toHaveBeenCalled();
});
it.each([
  {organization_id:"00000000-0000-4000-8000-000000000003"},
  {tenant_id:"00000000-0000-4000-8000-000000000003"},
  {request_id:"replayed"}, {observed_at:"2000-01-01T00:00:00Z"},
  {observed_at:"2999-01-01T00:00:00Z"}, {observed_at:null},
])("rejects mismatched or stale authority before ledger access: %j", async override => {
  setup();const fetcher=authorizedFetcher({},override);
  expect((await accountingRead(request(),session,fetcher)).status).toBe(403);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("returns an exact organization quota without JSON number rounding", async () => {
  setup();const quantity='{"amount":9223372036854775807,"unit":"tokens"}';
  const fetcher=authorizedFetcher(`{"scope":${JSON.stringify(scope)},"available":${quantity},"reserved":${quantity},"consumed":${quantity}}`);
  const input=new Request("https://portal.test/api/accounting",{method:"POST",headers:{Authorization:"Bearer tenant-session"},body:JSON.stringify({tenant_id:tenant,organization_id:org,operation:"balance",unit:"tokens"})});
  const response=await accountingRead(input,session,fetcher);
  expect(response.status).toBe(200);
  expect((await response.json()).available.amount).toBe("9223372036854775807");
});
it("never exposes another scope's balance", async () => {
  setup();const fetcher=authorizedFetcher({scope:{...scope,subject_id:"other"},units:["tokens"],operations:["balance"]});
  expect((await accountingRead(request(),session,fetcher)).status).toBe(503);
});


it("reads organization quota from Plane without contacting hosted Payment", async () => {
  setup();
  vi.stubEnv("NEXT_PUBLIC_PORTAL_INSTALL_MODE", "internal");
  vi.stubEnv("PORTAL_INTERNAL_PLANE_URL", "https://plane.example");
  const fetcher = authorizedFetcher({
    scope, units: ["milliseconds"], operations: ["balance", "reserve"],
    checkout: true, hosted_module: "https://unused.test",
  });
  const response = await accountingRead(request(), session, fetcher);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    scope, units: ["milliseconds"], operations: ["balance", "reserve"],
    checkout: false, reference_entitlements: false,
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
  const [target, options] = fetcher.mock.calls[1] ?? [];
  expect(String(target)).toBe(`https://plane.example/api/v1/hypermesh/accounting/organizations/${org}/capabilities`);
  expect(options?.headers).toEqual({Authorization: "Bearer tenant-session", "X-Tenant-ID": tenant});
  expect(options?.redirect).toBe("error");
});

it("refuses a plaintext Plane origin before forwarding credentials", async () => {
  setup();
  vi.stubEnv("NEXT_PUBLIC_PORTAL_INSTALL_MODE", "internal");
  vi.stubEnv("PORTAL_INTERNAL_PLANE_URL", "http://plane.example");
  const fetcher = vi.fn();
  expect((await accountingRead(request(), session, fetcher)).status).toBe(503);
  expect(fetcher).not.toHaveBeenCalled();
});
