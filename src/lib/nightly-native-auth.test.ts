// @vitest-environment node
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {server} from '@/test/setup';
import {encode} from 'next-auth/jwt';
import {NextRequest} from 'next/server';
import {createHmac} from 'node:crypto';
import {GET as verifySession} from '@/app/api/internal/nightly-session/route';
import {nightlyProviderFetch,createNightlyAuthority} from './nightly-run';

const origin='https://portal.test.hyperme.sh',run='123-1-portal-device-transfer',generation='c'.repeat(64);
const subject='11111111-1111-4111-8111-111111111111';
const scope={suite:'portal-device-transfer',subject,tenant:'22222222-2222-4222-8222-222222222222',organization:'',realm:'controlplane',issuer:'https://auth.test.hyperme.sh/realms/controlplane',clients:['controlplane-frontend'],origins:[origin],identities:{sea:[]}};
const config={version:1,owner:'portal',origin,authOrigin:'https://api.test.hyperme.sh',ownerKey:'a'.repeat(64),controllerKey:'b'.repeat(64),scopes:{[scope.suite]:scope}};
const grant='d'.repeat(64),secret='private-unit-authjs-secret-32-characters',cookieName='__Secure-authjs.session-token';
// This file substitutes fetch explicitly; avoid layering MSW's patched Headers.
beforeEach(()=>server.close());
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
function registry(){
  const state={run,active:true},calls:string[]=[];
  vi.stubEnv('AUTH_SECRET',secret);vi.stubEnv('AUTH_URL',origin);vi.stubEnv('AUTH_TRUST_HOST','true');vi.stubEnv('PORTAL_NIGHTLY_RUN_CONFIG',JSON.stringify(config));
  vi.stubGlobal('fetch',vi.fn(async(url:string,init:RequestInit)=>{
    expect(url).toBe(config.authOrigin+'/auth/nightly-run/v1/command');
    const raw=String(init.body),body=JSON.parse(raw);calls.push(body.action);
    expect(new Headers(init.headers).get('X-Nightly-Owner-Signature')).toBe(createHmac('sha256',Buffer.from(config.ownerKey,'hex')).update(raw).digest('hex'));
    const base={version:1,owner:'portal',run:state.run,generation};
    if(body.action==='complete')return Response.json({...base,operation:body.operation,completed:true});
    if(!state.active)return Response.json({}, {status:409});
    if(body.action==='verify')return Response.json({...base,active:true});
    return Response.json({...base,scope,operation:'33333333-3333-4333-8333-333333333333'});
  }));return {state,calls};
}
async function nativeCookie(){
  // Substitute the issuer's access JWT only. Auth.js encryption/decryption and
  // actual session handler/callbacks are exercised without a provider network.
  const access='header.'+Buffer.from(JSON.stringify({sub:subject,nightly_run:{run,generation}})).toString('base64url')+'.signature';
  return encode({secret,salt:cookieName,token:{sub:subject,accountSubject:subject,nightly_run:{run,generation},accessToken:access,accessTokenExpiresAt:Date.now()+300000,accessTokenRefreshAt:Date.now()+240000}});
}
it('actual Auth.js session endpoint refuses original encrypted cookie under successor grant',async()=>{
  const f=registry(),cookie=await nativeCookie();
  // Auth.js captures its secret when initialized, after this test's environment.
  const {GET}=await import('@/app/api/auth/[...nextauth]/route');
  const request=()=>new NextRequest(origin+'/api/auth/session',{headers:{cookie:`${cookieName}=${cookie}; __Host-nightly-run-grant=${grant}`}});
  const response=await GET(request());expect(response.status).toBe(200);expect((await response.json()).accountSubject).toBe(subject);
  expect(f.calls).toContain('complete');
  f.state.run='124-1-portal-device-transfer';
  const replay=await GET(request());const body=await replay.json();expect(body?.accountSubject).toBeUndefined();expect(body?.accessToken).toBeUndefined();
  f.state.active=false;expect((await GET(request())).status).toBe(409);
});
it('provider custom transport forwards only grant to the exact native issuer',async()=>{
  const f=registry();const rpc=fetch;
  const authority=createNightlyAuthority(config,rpc);
  const sent:Request[]=[];vi.stubGlobal('fetch',vi.fn(async(request:Request)=>{sent.push(request);return Response.json({});}));
  let nativeError:unknown;
  const response=await authority.request(new Request(origin+'/api/auth/callback/keycloak',{headers:{cookie:`__Host-nightly-run-grant=${grant}`}}),async()=>{
    try {
    await nightlyProviderFetch(scope.issuer+'/protocol/openid-connect/token',{method:'POST',body:'code=native'});
    await expect(nightlyProviderFetch('https://foreign.invalid/token')).rejects.toThrow('nightly-run-refused');
    return Response.json({});
    } catch(error) {nativeError=error;throw error;}
  });
  if(nativeError)throw nativeError;
  expect(response.status).toBe(200);expect(sent).toHaveLength(1);expect(sent[0].headers.get('X-Nightly-Run-Grant')).toBe(grant);
  expect(sent[0].headers.has('X-Nightly-Owner-Signature')).toBe(false);expect(f.calls).toContain('complete');
});

it('Edge verification reads actual encrypted cookie without renewal or provider calls',async()=>{
  const f=registry(),cookie=await nativeCookie();
  const request=new Request(origin+'/api/internal/nightly-session',{headers:{cookie:`${cookieName}=${cookie}; __Host-nightly-run-grant=${grant}`}});
  const response=await verifySession(request);
  expect(response.status).toBe(200);expect(response.headers.has('set-cookie')).toBe(false);
  expect(await response.json()).toEqual({accountSubject:subject,nightly_run:{run,generation}});
  expect(f.calls).toEqual(['admit','verify','complete']);
  f.state.active=false;expect((await verifySession(request)).status).toBe(409);
});

it('admits only the ordinary TEST subject with the fixture flow cookie', async () => {
  const f = registry();
  const fixtureSubject = '10963c44-91a2-542b-aa27-c63d7bacd9cb';
  vi.stubEnv('AUTH_KEYCLOAK_ISSUER', scope.issuer);
  vi.stubEnv('PORTAL_TEST_TENANT_SWITCH_SUBJECT', fixtureSubject);
  const { GET } = await import('@/app/api/auth/[...nextauth]/route');
  const mode = '__Host-portal-test-tenant-switch=1';
  async function cookie(accountSubject: string, mark?: { run: string, generation: string }) {
    const accessToken = 'header.' + Buffer.from(JSON.stringify({sub: accountSubject})).toString('base64url') + '.signature';
    return encode({secret, salt: cookieName, token: {
      sub: accountSubject, accountSubject, accessToken, nightly_run: mark,
      accessTokenExpiresAt: Date.now() + 300_000, accessTokenRefreshAt: Date.now() + 240_000,
    }});
  }
  const good = await cookie(fixtureSubject);
  const foreign = await cookie(subject);
  const marked = await cookie(fixtureSubject, {run, generation});
  const request = (path: string, value: string, marker?: string) =>
    new NextRequest(origin + path, {headers: {cookie: [cookieName + '=' + value, marker].filter(Boolean).join('; ')}});
  for (const verified of [
    await GET(request('/api/auth/session', good, mode)),
    await verifySession(request('/api/internal/nightly-session', good, mode)),
  ]) {
    expect(verified.status).toBe(200);
    const session = await verified.json();
    expect(session.accountSubject).toBe(fixtureSubject);
    expect(session.nightly_run).toBeUndefined();
  }
  for (const value of [foreign, marked]) {
    const denied = await GET(request('/api/auth/session', value, mode));
    expect((await denied.json())?.accountSubject).toBeUndefined();
    expect((await verifySession(request('/api/internal/nightly-session', value, mode))).status).toBe(409);
  }
  expect((await GET(request('/api/auth/session', good))).status).toBe(409);
  expect((await verifySession(request('/api/internal/nightly-session', good, mode + '; ' + mode))).status).toBe(409);
  expect(f.calls).toEqual([]);
});

it('native API proxy forwards the cookie grant only after encrypted-session verification',async()=>{
  const {nightlyApi}=await import('./nightly-api');
  const f=registry(),cookie=await nativeCookie(),authority=createNightlyAuthority(config,fetch);
  const access='header.'+Buffer.from(JSON.stringify({sub:subject,nightly_run:{run,generation}})).toString('base64url')+'.signature';
  const headers={cookie:`${cookieName}=${cookie}; __Host-nightly-run-grant=${grant}`,Authorization:'Bearer '+access};
  const request=(path:string)=>new Request(origin+'/api/internal/nightly-api?path='+encodeURIComponent(path),{headers});
  let calls=0;
  const upstream:typeof fetch=async(url,init)=>{calls++;expect(String(url)).toBe('https://api.test.hyperme.sh/api/v1/authority/contexts');expect(new Headers(init?.headers).get('X-Nightly-Run-Grant')).toBe(grant);expect(new Headers(init?.headers).has('cookie')).toBe(false);expect(init?.redirect).toBe('error');return Response.json({tenants:[{id:scope.tenant}]});};
  const req=request('/api/v1/authority/contexts');
  expect((await authority.request(req,()=>nightlyApi(req,upstream))).status).toBe(200);
  expect(f.calls.slice(-1)).toEqual(['complete']);expect(calls).toBe(1);
  for(const path of ['https://foreign.invalid/api/v1/authority/contexts','/auth/network-session','/api/v1/authority/login-tenant']){
    const invalid=request(path);expect((await authority.request(invalid,()=>nightlyApi(invalid,upstream))).status).toBe(409);
  }
  f.state.run='124-1-portal-device-transfer';
  expect((await authority.request(req,()=>nightlyApi(req,upstream))).status).toBe(409);expect(calls).toBe(1);
});

it('expired access with a renewable encrypted session can mount native recovery without rotating here',async()=>{
  const f=registry();
  async function request(refreshToken?:string){
    const cookie=await encode({secret,salt:cookieName,token:{sub:subject,accountSubject:subject,nightly_run:{run,generation},accessTokenExpiresAt:Date.now()-1000,refreshToken}});
    return new Request(origin+'/api/internal/nightly-session',{headers:{cookie:`${cookieName}=${cookie}; __Host-nightly-run-grant=${grant}`}});
  }
  const response=await verifySession(await request('isolated-refresh'));
  expect(response.status).toBe(200);expect(response.headers.has('set-cookie')).toBe(false);
  expect(f.calls).toEqual(['admit','verify','complete']);
  expect((await verifySession(await request())).status).toBe(409);
  f.state.active=false;expect((await verifySession(await request('isolated-refresh'))).status).toBe(409);
});
