import {createHash} from "node:crypto";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {feedbackRequest} from "./feedback-server";
import {NOTICE,PURPOSE,minimizeFeedback} from "./feedback-contract";
const tenant="11111111-1111-4111-8111-111111111111";
const claims={iss:"https://issuer.test",sub:"owner",tenant_id:tenant,device_id:"device",exp:4102444800};
const session=(extra={})=>({accountSubject:"owner",accessToken:"e30."+Buffer.from(JSON.stringify({...claims,...extra})).toString("base64url")+".signature"});
const scope=createHash("sha256").update(JSON.stringify([claims.iss,claims.sub,claims.tenant_id,claims.device_id])).digest("hex");
const consent={scope,enabled:false,revision:0,notice:NOTICE,purpose:PURPOSE};
const request=(body:unknown,origin="https://portal.test")=>new Request("https://portal.test/api/feedback",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)});
const report={action:"submit",scope,tenant_id:tenant,request_id:"22222222-2222-4222-8222-222222222222",consent_revision:1,category:"bug",title:"A useful title",body:"The menu closes before I can choose an option.",preview_confirmed:true};
beforeEach(()=>{vi.stubEnv("AUTH_URL","https://portal.test");vi.stubEnv("PORTAL_FEEDBACK_ENABLED","true");vi.stubEnv("PORTAL_FEEDBACK_INTAKE_URL","https://intake.test");});
afterEach(()=>vi.unstubAllEnvs());
describe("session-bound intake transport",()=>{
  it("defaults disabled and never forwards unauthenticated or incompatible credentials",async()=>{
    const fetcher=vi.fn();
    for(const auth of [null,{accountSubject:"owner",accessToken:"opaque-plane"},session({sub:"other"}),session({tenant_id:"other"}),session({device_id:null}),session({exp:1})]){
      expect((await feedbackRequest(request({action:"read",tenant_id:tenant}),auth,fetcher)).status).toBeGreaterThanOrEqual(400);
    }
    vi.stubEnv("PORTAL_FEEDBACK_ENABLED","");expect((await feedbackRequest(request({action:"read",tenant_id:tenant}),session(),fetcher)).status).toBe(503);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each(["http://intake.test","https://user:pass@intake.test","https://intake.test/private","https://intake.test/?secret=x","https://intake.test/#x"])("refuses unsafe configured destination %s",async(url)=>{
    vi.stubEnv("PORTAL_FEEDBACK_INTAKE_URL",url);const fetcher=vi.fn();expect((await feedbackRequest(request({action:"read",tenant_id:tenant}),session(),fetcher)).status).toBeGreaterThanOrEqual(400);expect(fetcher).not.toHaveBeenCalled();
  });
  it("rejects cross-origin requests, unknown fields and oversize streamed input",async()=>{
    const fetcher=vi.fn();
    for(const req of [request(report,"https://attacker.test"),request({...report,attachments:["private"]}),request({...report,body:"x".repeat(25000)}),request({...report,preview_confirmed:false})]){
      expect((await feedbackRequest(req,session(),fetcher)).status).toBeGreaterThanOrEqual(400);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("forwards only the server session, fixed component, exact preview and idempotency key",async()=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json({state:"pending",body:"do not echo",subject:"private"}));
    const req=request(report);req.headers.set("Authorization","Bearer attacker");
    const result=await feedbackRequest(req,session(),fetcher);
    expect(await result.json()).toEqual({state:"pending"});expect(result.headers.get("cache-control")).toContain("no-store");
    const [url,init]=fetcher.mock.calls[0];expect(String(url)).toBe("https://intake.test/v1/reports");
    expect(init.headers.Authorization).toBe("Bearer "+session().accessToken);expect(init.headers["Idempotency-Key"]).toBe(report.request_id);
    expect(JSON.parse(init.body)).toEqual({consent_revision:1,category:"bug",component:"portal",title:report.title,body:report.body,preview_confirmed:true});
    expect(init.redirect).toBe("error");expect(init.cache).toBe("no-store");
  });
  it("refuses a device/account switch after preview before forwarding any report",async()=>{
    const fetcher=vi.fn();const result=await feedbackRequest(request(report),session({device_id:"other-device"}),fetcher);
    expect(result.status).toBe(409);expect(fetcher).not.toHaveBeenCalled();
  });
  it("round trips consent revision and fixes the notice and purpose",async()=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json({...consent,enabled:true,revision:1}));
    const result=await feedbackRequest(request({action:"consent",tenant_id:tenant,enabled:true,expected_revision:0,scope}),session(),fetcher);
    expect(await result.json()).toEqual({...consent,enabled:true,revision:1});
    expect(fetcher.mock.calls[0][1].method).toBe("PUT");expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({enabled:true,expected_revision:0,notice:NOTICE,purpose:PURPOSE});
  });
  it("never forwards unminimized private text",async()=>{
    const fetcher=vi.fn();expect((await feedbackRequest(request({...report,body:"Contact me at private@example.com"}),session(),fetcher)).status).toBe(422);expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([401,403,409,429,500])("returns fixed refusal for status %s without upstream content",async(status)=>{
    const fetcher=vi.fn().mockResolvedValue(new Response("private provider data",{status}));
    const result=await feedbackRequest(request(report),session(),fetcher);expect(await result.text()).not.toContain("private provider data");expect(result.status).toBe(status===500?503:status);
  });
  it("bounds successful responses and rejects malformed consent",async()=>{
    for(const data of [{...consent,revision:-1},{...consent,notice:"unknown"},{...consent,extra:"x".repeat(25000)}]){
      const result=await feedbackRequest(request({action:"read",tenant_id:tenant}),session(),vi.fn().mockResolvedValue(Response.json(data)));expect(result.status).toBe(503);
    }
  });
});
describe("local minimization",()=>{
  it.each(["private@example.com","192.168.1.7","2001:db8::1","/home/bob/private.txt","C:\\Users\\bob\\private.txt","Bearer secret123","api_key=abc123","```secret source```","Prompt: private conversation","-----BEGIN PRIVATE KEY-----secret"])("removes known private pattern",value=>{
    const result=minimizeFeedback("Menu problem\n"+value);expect(result).not.toContain(value);expect(minimizeFeedback(result)).toBe(result);
  });
});
