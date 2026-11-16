// @vitest-environment node
import { test, expect, vi, afterEach } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";
import { createPortalExperimentConsumer } from "./experiment-consumer";
import { createExperimentPrivacy } from "./experiment-privacy";
import type { ExperimentNativeSession } from "./experiment-identity";
const site = "https://portal.example.test", user = "https://user.example.test";
const tenants = ["12345678-1234-4234-8234-123456789abc", "22345678-1234-4234-8234-123456789abc"];
const keys = tenants.map(() => generateKeyPairSync("ed25519"));
const bindings = tenants.map((tenant, i) => ({ tenant, secret: String(i+1).repeat(64), previousSecrets: [],
  publicKey: keys[i].publicKey.export({ type: "spki", format: "pem" }).toString(), storageOrigin: `https://storage${i}.example.test`,
  cacheKey: `cache-key-private-${i}`, outboxKey: `outbox-key-private-${i}`,
  primaryConnection: "InstrumentationKey=11111111-1111-4111-8111-111111111111", secondaryConnection: null, primaryV2: true, secondaryV2: false }));
afterEach(() => vi.unstubAllGlobals());
function fixture(measurements: Record<string,string> = {}) {
  const records = new Map<string, { value: string; revision: string }>(); let seq = 0;
  const events: Array<{ name: string; properties: Record<string,string> }> = [], reads: string[] = [];
  const observed: string[] = [];
  const sessionRows: Array<{Metric:string}> = []; let sessionReply: (()=>Promise<Response>) | undefined;
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const target = String(url), headers = new Headers(init?.headers);
    if(target.startsWith("https://relay")) {
      const i=Number(new URL(target).hostname[5]); const a=JSON.parse(headers.get("x-experiment-attribution")!);
      expect(headers.get("authorization")).toBe("Bearer "+String(i+7).repeat(64));
      expect(a.experiment).toBe("workspace-welcome");
      if(a.operation === "portal-network-session") {
        expect(headers.get("x-experiment-session-bearer")).toBe("private-native-token");
        expect(JSON.parse(String(init?.body))).toEqual({tenant_id:tenants[i]});
        const response=await (sessionReply?.()??Promise.resolve(Response.json({access_token:"scoped-token",expires_in:60})));
        response.headers.set("x-experiment-action",a.action);return response;
      }
      expect(a.operation).toBe("portal-outbox-read");
      observed.push(tenants[i]); const found=records.get(bindings[i].storageOrigin+"/api/v1/storage/records/experiments/portal-outbox-"+a.target);
      return new Response(found?.value??null,{status:found?200:404,headers:{"x-experiment-action":a.action,...(found?{etag:`"${found.revision}"`}:{})}});
    }
    if(new URL(target).hostname === "login.microsoftonline.com") return Response.json({access_token:"server-token",token_type:"Bearer",expires_in:3600});
    if(new URL(target).hostname.endsWith(".ingest.monitor.azure.com")) {sessionRows.push(...JSON.parse(String(init?.body)));return new Response(null,{status:204});}
    if (target === user + "/api/v1/authority/contexts") {
      expect(headers.get("authorization")).toBe("Bearer private-native-token");
      expect(headers.has("x-tenant-id")).toBe(false);
      return Response.json({ tenants: tenants.map(id => ({ id })) });
    }
    const i = bindings.findIndex(b => target.startsWith(b.storageOrigin + "/"));
    if (i >= 0) {
      expect(headers.get("x-tenant-id")).toBe(tenants[i]);
      if (target.endsWith("/portal-cache")) {
        expect(headers.get("x-api-key")).toBe(bindings[i].cacheKey); reads.push(tenants[i]);
        const now = Math.floor(Date.now()/1000);
        const payload = JSON.stringify({version:1,audience:"portal",sequence:1,issuedAt:now,expiresAt:now+300,
          experiments:[{key:"workspace-welcome",control:"control",variants:["control","welcome"],weights:[0,1],disabled:false}]});
        return Response.json({payload,signature:sign(null,Buffer.from(payload),keys[i].privateKey).toString("base64url")});
      }
      expect(headers.get("x-api-key")).toBe(bindings[i].outboxKey);
      const found = records.get(target);
      if (init?.method === "GET") return new Response(found?.value ?? null,{status:found?200:404,headers:found?{etag:`"${found.revision}"`}:{}});
      if (found ? headers.get("if-match") !== `"${found.revision}"` : headers.get("if-none-match") !== "*") return new Response(null,{status:412});
      records.set(target,{value:String(init?.body),revision:(++seq).toString(16).padStart(64,"0")});
      return new Response(null,{status:found?204:201});
    }
    expect(target).toBe("https://dc.applicationinsights.azure.com/v2/track");
    events.push(JSON.parse(String(init?.body)).data.baseData); return new Response(null,{status:200});
  });
  const env = {...measurements,PORTAL_EXPERIMENT_ORIGIN:site,PORTAL_EXPERIMENT_USER_ORIGIN:user,PORTAL_EXPERIMENT_DEFAULT_TENANT:tenants[0],PORTAL_EXPERIMENTS_ENABLED:"1",PORTAL_EXPERIMENT_BINDINGS:JSON.stringify(bindings)};
  const app = createPortalExperimentConsumer(env);
  function browser() {
    const jar = new Map<string,string>();
    const cookies = () => [...jar].map(([k,v])=>`${k}=${v}`).join("; ");
    async function post(body: Record<string,unknown>, session: ExperimentNativeSession = null, cookieOverride?: string) {
      const response = await app.handle(new Request(site+"/api/experiments/consumer",{method:"POST",headers:{origin:site,"content-type":"application/json",cookie:cookieOverride??cookies()},body:JSON.stringify(body)}),session);
      for (const row of response.headers.getSetCookie()) { const pair=row.split(";")[0], at=pair.indexOf("="); if(row.includes("Max-Age=0")) jar.delete(pair.slice(0,at)); else jar.set(pair.slice(0,at),pair.slice(at+1)); }
      return response;
    }
    return {post,cookies,jar};
  }
  return {app,env,browser,events,records,reads,observed,sessionRows,setSessionReply:(reply:()=>Promise<Response>)=>{sessionReply=reply;}};
}
const native = () => ({accountSubject:"verified-account",accessToken:"private-native-token",accessTokenExpiresAt:Date.now()+60000,expires:new Date(Date.now()+60000).toISOString()});
test("anonymous visible assignment survives native sign-in and only named authenticated conversion is accepted",async()=>{
  const f=fixture(), b=f.browser();
  try {
    expect((await b.post({action:"consent",tenant:null,allowed:true})).status).toBe(200);
    const shown=await (await b.post({action:"evaluate",tenant:null})).json(); expect(shown.variant).toBe("welcome");
    expect((await b.post({action:"exposure",tenant:null,display:shown.display,eventId:"12345678-1234-4234-8234-123456789abc"})).status).toBe(200);
    expect((await b.post({action:"conversion",tenant:null,display:shown.display,eventId:"22345678-1234-4234-8234-123456789abc"})).status).toBe(400);
    const signed=await (await b.post({action:"evaluate",tenant:tenants[0]},native())).json(); expect(signed.cohort).toBe(shown.cohort);
    expect((await b.post({action:"conversion",tenant:tenants[0],display:shown.display,eventId:"22345678-1234-4234-8234-123456789abc"},native())).status).toBe(200);
    expect(f.events).toHaveLength(2); expect(f.events[1].properties.assignment_hash).toBe(f.events[0].properties.assignment_hash);
    expect(f.events[1].properties.conversion_key).toBe("workspace_opened"); expect(JSON.stringify(f.events)).not.toContain("verified-account");
  } finally {await f.app.close();}
});
test("simultaneous tenant consumers isolate credentials, consent, assignments and signed displays",async()=>{
  const f=fixture(), a=f.browser(), b=f.browser();
  try {
    await Promise.all([a.post({action:"consent",tenant:tenants[0],allowed:true},native()),b.post({action:"consent",tenant:tenants[1],allowed:true},native())]);
    const [x,y]=await Promise.all([a.post({action:"evaluate",tenant:tenants[0]},native()).then(r=>r.json()),b.post({action:"evaluate",tenant:tenants[1]},native()).then(r=>r.json())]);
    expect(x.variant).toBe("welcome");expect(y.variant).toBe("welcome");expect(x.cohort).not.toBe(y.cohort);expect(new Set(f.reads)).toEqual(new Set(tenants));
    expect((await b.post({action:"exposure",tenant:tenants[1],display:x.display,eventId:"12345678-1234-4234-8234-123456789abc"},native())).status).toBe(400);
    const switched=await a.post({action:"evaluate",tenant:tenants[1]},native()); expect((await switched.json()).consented).toBe(false);expect(a.jar.size).toBe(0);
    expect([...f.records.values()].some(r=>JSON.parse(r.value).revoked)).toBe(true);
    expect(f.events).toHaveLength(0);
  } finally {await f.app.close();}
});
test("withdrawal works while disabled and stale tabs cannot reuse revoked consent",async()=>{
  const f=fixture(), b=f.browser();
  try {
    await b.post({action:"consent",tenant:null,allowed:true}); const stale=b.cookies();
    expect((await (await b.post({action:"status",tenant:"33333333-3333-4333-8333-333333333333"},native())).json()).consented).toBe(true);
    f.env.PORTAL_EXPERIMENTS_ENABLED="0";
    expect((await (await b.post({action:"status",tenant:null})).json()).consented).toBe(true);
    expect((await b.post({action:"consent",tenant:null,allowed:true})).status).toBe(503);
    const withdrawn=await b.post({action:"consent",tenant:"no-longer-selected",allowed:false});
    expect(withdrawn.status).toBe(200);expect(await withdrawn.json()).toEqual({consented:false,withdrawalVerified:true});expect(b.jar.size).toBe(0);
    f.env.PORTAL_EXPERIMENTS_ENABLED="1";
    expect((await (await b.post({action:"evaluate",tenant:null},null,stale)).json()).consented).toBe(false);
    const invalid=await b.post({action:"consent",tenant:null,allowed:false},null,"__Host-portal-experiment-consent=malformed");
    expect(invalid.status).toBe(200);expect(await invalid.json()).toEqual({consented:false,withdrawalVerified:false});
    expect(await (await b.post({action:"consent",tenant:null,allowed:false},null,"")).json()).toEqual({consented:false,withdrawalVerified:true});
  } finally {await f.app.close();}
});
test("caller identity, error totals and anonymous foreign tenant selection are refused",async()=>{
  const f=fixture(), b=f.browser();
  try {
    expect((await b.post({action:"evaluate",tenant:null,subject:"injected"})).status).toBe(400);
    expect((await b.post({action:"error",tenant:null,failures:9000})).status).toBe(400);
    expect((await b.post({action:"consent",tenant:tenants[1],allowed:true})).status).toBe(403);
    expect(f.reads).toHaveLength(0);expect(f.records.size).toBe(0);
  } finally {await f.app.close();}
});
test("User outage cannot hide signed consent or prevent withdrawal",async()=>{
  const f=fixture(),b=f.browser();
  try{
    await b.post({action:"consent",tenant:null,allowed:true});
    const transport=globalThis.fetch;let authorityCalls=0;
    vi.stubGlobal("fetch",async(url:Parameters<typeof fetch>[0],init?:RequestInit)=>{
      if(String(url)===user+"/api/v1/authority/contexts"){authorityCalls++;throw Error("offline");}
      return transport(url,init);
    });
    const status=await b.post({action:"status",tenant:tenants[0]},native());
    expect(status.status).toBe(200);expect((await status.json()).consented).toBe(true);expect(authorityCalls).toBe(0);
    expect((await b.post({action:"evaluate",tenant:tenants[0]},native())).status).toBe(503);
    expect((await b.post({action:"consent",tenant:tenants[0],allowed:false},native())).status).toBe(200);
    expect(authorityCalls).toBe(1);expect(b.jar.size).toBe(0);
  }finally{await f.app.close();}
});

test("fresh valid authority denial is 403 while malformed authority stays unavailable",async()=>{
  const f=fixture(),b=f.browser(),transport=globalThis.fetch;
  try{
    let malformed=false;
    vi.stubGlobal("fetch",async(url:Parameters<typeof fetch>[0],init?:RequestInit)=>{
      if(String(url)===user+"/api/v1/authority/contexts")return Response.json({tenants:malformed?[{id:"invalid"}]:[{id:tenants[0]}]});
      return transport(url,init);
    });
    const denied=await b.post({action:"consent",tenant:tenants[1],allowed:true},native());
    expect(denied.status).toBe(403);expect(await denied.json()).toEqual({error:"Tenant selection refused"});
    expect(f.reads).toHaveLength(0);expect(f.records.size).toBe(0);
    for (const tenant of tenants) {
      const unavailable=await b.post({action:"consent",tenant,allowed:true},null,"__Secure-authjs.session-token=stale");
      expect(unavailable.status).toBe(503);
    }
    malformed=true;
    expect((await b.post({action:"consent",tenant:tenants[1],allowed:true},native())).status).toBe(503);
    expect(f.reads).toHaveLength(0);expect(f.records.size).toBe(0);
  }finally{await f.app.close();}
});

test("withdrawal acknowledges expired valid consent but refuses retired or duplicate tokens",async()=>{
  const f=fixture(), b=f.browser();
  try {
    for (const secret of [bindings[0].secret,"f".repeat(64)]) {
      const privacy=createExperimentPrivacy({tenant:tenants[0],origin:site,secret:Buffer.from(secret,"hex"),clock:()=>Math.floor(Date.now()/1000)-86500});
      const cookie=(await privacy.consent()).split(";")[0];
      const response=await b.post({action:"consent",tenant:null,allowed:false},null,cookie);
      expect(await response.json()).toEqual({consented:false,withdrawalVerified:secret===bindings[0].secret});
    }
    const duplicate=await b.post({action:"consent",tenant:null,allowed:false},null,"__Host-portal-experiment-consent=a; __Host-portal-experiment-consent=b");
    expect(await duplicate.json()).toEqual({consented:false,withdrawalVerified:false});
  } finally {await f.app.close();}
});

test("enabled native consumers measure verified outbox reads with separate tenant credentials",async()=>{
 const {mkdtemp,writeFile,rm}=await import("node:fs/promises");const {tmpdir}=await import("node:os");const {join}=await import("node:path");
 const dir=await mkdtemp(join(tmpdir(),"portal-measures-"));let f:ReturnType<typeof fixture>|undefined;
 try{
  const config=[];
  for(let i=0;i<2;i++){
   const secretFile=join(dir,"azure"+i),relaySecretFile=join(dir,"relay"+i);
   await writeFile(secretFile,"private-ingestion-secret-"+i,{mode:0o600});await writeFile(relaySecretFile,String(i+7).repeat(64),{mode:0o600});
   config.push({tenant:tenants[i],clientId:tenants[i],directory:tenants[0],endpoint:"https://test.ingest.monitor.azure.com",rule:"dcr-"+String(i+5).repeat(32),relayOrigin:`https://relay${i}.example.test`,secretFile,relaySecretFile,sampleEvery:1});
  }
  f=fixture({PORTAL_MEASUREMENTS_ENABLED:"1",PORTAL_MEASUREMENTS_BINDINGS:JSON.stringify(config)});
  await Promise.all(tenants.map(async tenant=>{const b=f!.browser();await b.post({action:"consent",tenant,allowed:true},native());const shown=await(await b.post({action:"evaluate",tenant},native())).json();

   expect((await b.post({action:"exposure",tenant,display:shown.display,eventId:"12345678-1234-4234-8234-123456789abc"},native())).status).toBe(200);
  }));expect(new Set(f.observed)).toEqual(new Set(tenants));
 }finally{await f?.app.close();await rm(dir,{recursive:true,force:true});}
});

test("session observations require retained assignment and survive only a current consent ledger",async()=>{
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const dir=await mkdtemp(join(tmpdir(),'portal-session-'));let f:ReturnType<typeof fixture>|undefined;
 try{
  const config=[];
  for(let i=0;i<2;i++){
   const secretFile=join(dir,'azure'+i),relaySecretFile=join(dir,'relay'+i);
   await writeFile(secretFile,'private-ingestion-secret-'+i,{mode:0o600});await writeFile(relaySecretFile,String(i+7).repeat(64),{mode:0o600});
   config.push({tenant:tenants[i],clientId:tenants[i],directory:tenants[0],endpoint:'https://test.ingest.monitor.azure.com',rule:'dcr-'+String(i+5).repeat(32),relayOrigin:`https://relay${i}.example.test`,secretFile,relaySecretFile,sampleEvery:1});
  }
  f=fixture({PORTAL_MEASUREMENTS_ENABLED:'1',PORTAL_SESSION_MEASUREMENTS_ENABLED:'1',PORTAL_MEASUREMENTS_BINDINGS:JSON.stringify(config)});
  const b=f.browser(),direct=vi.fn(async()=>Response.json({access_token:'direct-token',expires_in:60}));
  const exchange=()=>f!.app.sessionScope({tenant:tenants[0],cookies:b.cookies(),session:native(),operation:'portal-network-session',body:JSON.stringify({tenant_id:tenants[0]})},direct);
  expect((await exchange()).ok).toBe(true);expect(direct).toHaveBeenCalledTimes(1);
  await b.post({action:'consent',tenant:tenants[0],allowed:true},native());
  await exchange();expect(direct).toHaveBeenCalledTimes(2);
  await b.post({action:'evaluate',tenant:tenants[0]},native());
  expect((await exchange()).ok).toBe(true);expect(direct).toHaveBeenCalledTimes(2);
  await vi.waitFor(()=>expect(f!.sessionRows.some(r=>r.Metric==='session_failure_rate')).toBe(true));
  await new Promise(resolve=>setTimeout(resolve,10));f.sessionRows.length=0;
  f.setSessionReply(async()=>new Response('x'.repeat(40000)));
  await expect(exchange()).rejects.toThrow('Invalid native session reply');
  expect(direct).toHaveBeenCalledTimes(2);
  await new Promise(resolve=>setTimeout(resolve,10));expect(f.sessionRows).toEqual([]);
  f.setSessionReply(async()=>new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(65537));}}),{status:403}));
  await expect(exchange()).rejects.toThrow();
  await new Promise(resolve=>setTimeout(resolve,10));expect(f.sessionRows).toEqual([]);
  f.setSessionReply(async()=>{
   await b.post({action:'consent',tenant:tenants[0],allowed:false},native());
   return Response.json({access_token:'scoped-token',expires_in:60});
  });
  expect((await exchange()).ok).toBe(true);
  await new Promise(resolve=>setTimeout(resolve,10));expect(f.sessionRows).toEqual([]);expect(direct).toHaveBeenCalledTimes(2);
 }finally{await f?.app.close();await rm(dir,{recursive:true,force:true});}
});

test("unavailable optional measurement admission uses the native exchange exactly once",async()=>{
 const f=fixture({PORTAL_SESSION_MEASUREMENTS_ENABLED:'1',PORTAL_MEASUREMENTS_ENABLED:'1'});
 const direct=vi.fn(async()=>Response.json({access_token:'native-scope',expires_in:60}));
 const input={tenant:tenants[0],cookies:'',session:native(),operation:'portal-network-session' as const,body:JSON.stringify({tenant_id:tenants[0]})};
 try{
  // Missing private measurement configuration cannot block an unconsented user.
  expect((await f.app.sessionScope(input,direct)).ok).toBe(true);expect(direct).toHaveBeenCalledTimes(1);
  vi.stubGlobal('fetch',async()=>{throw Error('User authority unavailable');});
  expect((await f.app.sessionScope(input,direct)).ok).toBe(true);expect(direct).toHaveBeenCalledTimes(2);
 }finally{await f.app.close();}
});
