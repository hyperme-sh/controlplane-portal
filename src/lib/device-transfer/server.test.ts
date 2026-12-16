// @vitest-environment node
import {createHash} from 'node:crypto';
import {describe,it,expect,vi} from 'vitest';
vi.mock("../portal-secret", () => ({ portalSecret: (_: string, env = process.env) => env.PORTAL_DEVICE_TRANSFER_CONFIG }));
import {deviceTransferServer} from './server';
import {transferConfig} from './config';
const origin='https://portal.example',tenant='00000000-0000-0000-0000-000000000001';
const scope={sourceOrigin:origin,destinationOrigin:origin,application:'hyperme.sh',tenant,audience:'portal'};
const binding={scope,auth:'https://edge.example/auth/sea-device-link/v1/',acl:'https://edge.example/api/v1/acl/sociacl/device-transfer/'};
const env={PORTAL_DEVICE_TRANSFER_CONFIG:JSON.stringify({v:1,origin,bindings:[binding]})};
const session={accountSubject:'person',expires:new Date(Date.now()+60000).toISOString()};
const fixturePrincipal='B8Iw0gtay4TidRJFz-psZiiSvPhIagGBJ6peFgSab92KtTJtD2m1twjrWVq07W72.VXew2zvL1KCoQwbgM272XDt5lJ-HO1s00bZo_utEFDolv-B53EvsNuguh65kJBnp';
const fixtureEpub='EMvdmXTv89JPyMx5n3blU3L_D70U-6JoVaVzTvSzgYg.B_b0CP3o9X3I7tWrxA_F1VhXpjeMuIJCtQWnOh7LN5c';
const person={sub:'person',tenant_id:tenant,scopes:['auth:device:transfer','acl:identity:transfer']};
function request(operation='config',body:unknown={},headers:Record<string,string>={},requestOrigin=origin){return new Request(requestOrigin+'/api/identity/device-transfer',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer tenant.token','X-Tenant-ID':tenant,...headers},body:JSON.stringify({operation,body})});}
function owner(value:unknown=person){return vi.fn<typeof fetch>().mockImplementation(async()=>Response.json(value));}
describe('portal person and scope boundary',()=>{
 it('binds native person to authenticated tenant and forwards tenant to ACL',async()=>{
  const fetcher=owner();const configured=await deviceTransferServer(request(),session,env,fetcher);expect(configured.status).toBe(200);const config=await configured.json();
  expect(fetcher.mock.calls[0][0]).toBe('https://edge.example/auth/me');
  fetcher.mockClear();fetcher.mockResolvedValueOnce(Response.json(person)).mockResolvedValueOnce(Response.json({v:1}));
  const identity={principal:fixturePrincipal,pub:fixturePrincipal,epub:fixtureEpub,rotationSeq:0};
  expect((await deviceTransferServer(request('state',{scope,identity},{'X-Device-Context':config.context}),session,env,fetcher)).status).toBe(200);
  expect(fetcher.mock.calls[1][0]).toBe(binding.acl+'state');expect(fetcher.mock.calls[1][1]?.headers).toMatchObject({Authorization:'Bearer tenant.token','X-Tenant-ID':tenant});
  for (const wrongCurve of [{pub:fixtureEpub}, {principal:fixtureEpub}, {epub:fixturePrincipal}]) {
   fetcher.mockClear();
   fetcher.mockResolvedValueOnce(Response.json(person));
   const invalid=await deviceTransferServer(request('state',{scope,identity:{...identity,...wrongCurve}},
    {'X-Device-Context':config.context}),session,env,fetcher);
   expect(invalid.ok).toBe(false);
   expect(fetcher).toHaveBeenCalledTimes(1);
  }
 });
 it.each([null,{...session,authError:'expired'},{...session,accountSubject:'apikey:test'},{...session,expires:'invalid'}])('refuses missing or invalid native session',async native=>{const f=owner();expect((await deviceTransferServer(request(),native,env,f)).status).toBe(401);expect(f).not.toHaveBeenCalled();});
 it.each([{...person,sub:'another-person'},{...person,tenant_id:'other'},{...person,scopes:[]},{...person,scopes:['acl:identity:transfer']}])('refuses a different person, tenant or missing scope',async p=>{expect((await deviceTransferServer(request(),session,env,owner(p))).status).toBe(403);});
 it('refuses cross-origin and unconfigured tenants before owner calls',async()=>{const f=owner();for(const headers of ([{Origin:'https://attacker.example'},{'X-Tenant-ID':'other'}] as Record<string,string>[]))expect((await deviceTransferServer(request('config',{},headers),session,env,f)).ok).toBe(false);expect(f).not.toHaveBeenCalled();});
 it('rejects stale account/config context and private fields without forwarding',async()=>{
  const f=owner();const c=await (await deviceTransferServer(request(),session,env,f)).json();f.mockClear();
  expect((await deviceTransferServer(request('state',{scope,identity:{}},{'X-Device-Context':'old'}),session,env,f)).status).toBe(409);expect(f).toHaveBeenCalledTimes(1);
  f.mockClear();expect((await deviceTransferServer(request('state',{scope,identity:{principal:'p',pub:'p',epub:'e',rotationSeq:0,privateMaterial:'refuse'}},{'X-Device-Context':c.context}),session,env,f)).ok).toBe(false);expect(f).toHaveBeenCalledTimes(1);
 });
 it('uses capability-only receiver relay transport after person authentication',async()=>{const f=owner();const c=await (await deviceTransferServer(request(),session,env,f)).json();f.mockClear();f.mockResolvedValueOnce(Response.json(person)).mockResolvedValueOnce(Response.json({v:1,result:null}));
  expect((await deviceTransferServer(request('relay',{session:'a'.repeat(43),action:'receive',scope,payload:{},headers:{'X-Pairing-Role':'receiver','X-Pairing-Capability':'b'.repeat(43)}},{'X-Device-Context':c.context}),session,env,f)).status).toBe(200);
  expect(f.mock.calls[0][1]?.headers).toHaveProperty('Authorization');expect(f.mock.calls[1][1]?.headers).not.toHaveProperty('Authorization');
 });
 it('requires exact HTTPS configuration and unique declared tenants',()=>{expect(transferConfig(tenant,env).scope).toEqual(scope);for(const bindings of [[binding,binding],[{...binding,auth:'http://edge.example/auth/sea-device-link/v1/'}]])expect(()=>transferConfig(tenant,{PORTAL_DEVICE_TRANSFER_CONFIG:JSON.stringify({v:1,origin,bindings})})).toThrow();});
});

it.each(['history', 'history-owner'])('keeps run-only media unavailable for %s', async operation => {
 const fetcher = owner({...person, scopes: [...person.scopes, 'acl:media:read', 'acl:media:write']});
 const configured = await deviceTransferServer(request(), session, env, fetcher);
 const {context, history} = await configured.json();
 expect(history).toBe(false);
 fetcher.mockClear();
 expect((await deviceTransferServer(request(operation, {}, {'X-Device-Context': context}), session, env, fetcher)).status).toBe(403);
 expect(fetcher).toHaveBeenCalledTimes(1);
});

describe('ordinary Portal TEST fixture history',()=>{
 const testOrigin='https://portal.test.hyperme.sh',testTenant='8f8e8d8c-7b6a-4a59-8c3d-2e1f0a9b8c7d';
 const fixtureSubject='c92fc0dd-c922-5c71-88da-bd91b38d14a4';
 const native={...session,accountSubject:fixtureSubject};
 const scoped={sub:fixtureSubject,tenant_id:testTenant,scopes:[...person.scopes,'acl:media:read','acl:media:write']};
 const configured={PORTAL_DEVICE_TRANSFER_CONFIG:JSON.stringify({v:1,origin:testOrigin,bindings:[{
  ...binding,scope:{...scope,sourceOrigin:testOrigin,destinationOrigin:testOrigin,tenant:testTenant},
  media:{subject:fixtureSubject,fixturePrincipal,storageKey:'read-fixture-only',storageWriteKey:'write-fixture-only'},
 }]})};
 const attempt='1'.repeat(32);
 function call(operation='config',body:unknown={},headers:Record<string,string>={}){
  return request(operation,body,{Origin:testOrigin,'X-Tenant-ID':testTenant,'X-Device-Fixture-Attempt':attempt,...headers},testOrigin);
 }
 it('exposes only attempt-scoped objects to the declared fixture with native scopes',async()=>{
  const fetcher=owner(scoped);
  const first=await (await deviceTransferServer(call(),native,configured,fetcher)).json();
  const next=await (await deviceTransferServer(call('config',{}, {'X-Device-Fixture-Attempt':'2'.repeat(32)}),native,configured,fetcher)).json();
  expect(first.history).toBe(true);
  expect(first.fixture.owner).toBe(fixturePrincipal);
  expect(first.fixture.objects.file).not.toBe(next.fixture.objects.file);
  expect(first.context).toBe(next.context);
  fetcher.mockClear();
  expect((await deviceTransferServer(call('history',{object:next.fixture.objects.file},{'X-Device-Context':first.context}),native,configured,fetcher)).status).toBe(403);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][1]?.headers).not.toHaveProperty('X-Nightly-Run-Grant');
 });
 it('reads the exact ACL-authorized ciphertext for the fresh receiver session',async()=>{
  const fetcher=owner(scoped);
  const {context,fixture}=await (await deviceTransferServer(call(),native,configured,fetcher)).json();
  const object=fixture.objects.file;
  const bytes=Buffer.alloc(33,7),sha256=createHash('sha256').update(bytes).digest('hex');
  const wrapContext={object,epoch:1,revisionId:'1'.repeat(64)};
  const grant={context:wrapContext,readerEpub:fixtureEpub,expiresAt:Math.floor(Date.now()/1000)+60,
   wrapBase64:Buffer.from(JSON.stringify({
    wrap:{...wrapContext,scope:'item-dek',target:'reader-epub',targetId:fixtureEpub,wrappedKey:'opaque'},
    reference:{sha256,length:bytes.length},
   })).toString('base64')};
  fetcher.mockClear();
  fetcher.mockResolvedValueOnce(Response.json(scoped)).mockResolvedValueOnce(Response.json(grant))
   .mockResolvedValueOnce(new Response(new Uint8Array(bytes),{headers:{
    'Content-Type':'application/octet-stream','Content-Length':String(bytes.length),ETag:'"'+sha256+'"',
   }}));
  const result=await deviceTransferServer(call('history',{object},{'X-Device-Context':context}),native,configured,fetcher);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({grant,ciphertext:bytes.toString('base64')});
  expect(fetcher.mock.calls[1][1]?.headers).toMatchObject({Authorization:'Bearer tenant.token','X-Tenant-ID':testTenant});
  expect(fetcher.mock.calls[2][1]?.headers).toMatchObject({'X-Api-Key':'read-fixture-only'});
 });
 it('does not enable history for another authorized subject, missing scopes, or a missing attempt',async()=>{
  for(const [personSession,claims,run] of [
   [{...native,accountSubject:'other'}, {...scoped,sub:'other'}, attempt],
   [native,{...scoped,scopes:person.scopes},attempt],
   [native,scoped,''],
  ] as const){
   const result=await deviceTransferServer(call('config',{}, {'X-Device-Fixture-Attempt':run}),personSession,configured,owner(claims));
   expect(result.status).toBe(200);
   expect(await result.json()).toMatchObject({history:false});
  }
 });
});
