// @vitest-environment node
import {createHash} from 'node:crypto';
import * as nightly from '../nightly-run';
import {describe,it,expect,vi} from 'vitest';
import {deviceTransferServer} from './server';
import {transferConfig} from './config';
const origin='https://portal.example',tenant='00000000-0000-0000-0000-000000000001';
const scope={sourceOrigin:origin,destinationOrigin:origin,application:'hyperme.sh',tenant,audience:'portal'};
const binding={scope,auth:'https://edge.example/auth/sea-device-link/v1/',acl:'https://edge.example/api/v1/acl/sociacl/device-transfer/'};
const env={PORTAL_DEVICE_TRANSFER_CONFIG:JSON.stringify({v:1,origin,bindings:[binding]})};
const session={accountSubject:'person',expires:new Date(Date.now()+60000).toISOString()};
const person={sub:'person',tenant_id:tenant,scopes:['auth:device:transfer','acl:identity:transfer']};
function request(operation='config',body:unknown={},headers:Record<string,string>={},requestOrigin=origin){return new Request(requestOrigin+'/api/identity/device-transfer',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer tenant.token','X-Tenant-ID':tenant,...headers},body:JSON.stringify({operation,body})});}
function owner(value:unknown=person){return vi.fn<typeof fetch>().mockImplementation(async()=>Response.json(value));}
describe('portal person and scope boundary',()=>{
 it('binds native person to authenticated tenant and forwards tenant to ACL',async()=>{
  const fetcher=owner();const configured=await deviceTransferServer(request(),session,env,fetcher);expect(configured.status).toBe(200);const config=await configured.json();
  expect(fetcher.mock.calls[0][0]).toBe('https://edge.example/auth/me');
  fetcher.mockClear();fetcher.mockResolvedValueOnce(Response.json(person)).mockResolvedValueOnce(Response.json({v:1}));
  const identity={principal:'public-principal',pub:'public-signing',epub:'public-encryption',rotationSeq:0};
  expect((await deviceTransferServer(request('state',{scope,identity},{'X-Device-Context':config.context}),session,env,fetcher)).status).toBe(200);
  expect(fetcher.mock.calls[1][0]).toBe(binding.acl+'state');expect(fetcher.mock.calls[1][1]?.headers).toMatchObject({Authorization:'Bearer tenant.token','X-Tenant-ID':tenant});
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

describe('Portal TEST encrypted history', () => {
 const portalOrigin='https://portal.test.hyperme.sh',subject='00000000-0000-0000-0000-000000000002';
 const portalScope={...scope,sourceOrigin:portalOrigin,destinationOrigin:portalOrigin};
 const portalEnv={PORTAL_DEVICE_TRANSFER_CONFIG:JSON.stringify({v:1,origin:portalOrigin,bindings:[
  {...binding,scope:portalScope,media:{subject,storageKey:'unit-test-only-storage-key'}},
 ]})};
 const portalSession={...session,accountSubject:subject};
 const object='media_p_'+'1'.repeat(128)+'_'+'2'.repeat(32);
 const encrypted=Buffer.alloc(48,7),sha256=createHash('sha256').update(encrypted).digest('hex');
 const context={object,epoch:1,revisionId:'3'.repeat(64)},readerEpub='A'.repeat(43)+'.'+'B'.repeat(43);
 const wrap={...context,scope:'item-dek',target:'reader-epub',targetId:readerEpub,wrappedKey:'opaque'};
 const grant={context,readerEpub,expiresAt:Math.floor(Date.now()/1000)+60,
  wrapBase64:Buffer.from(JSON.stringify({wrap,reference:{sha256,length:encrypted.length}})).toString('base64')};
 const scopeHeaders={Origin:portalOrigin,'X-Device-Context':createHash('sha256')
  .update(JSON.stringify([subject,transferConfig(tenant,portalEnv).digest])).digest('hex')};
 const call=(f:typeof fetch)=>deviceTransferServer(request('history',{object},scopeHeaders,portalOrigin),portalSession,portalEnv,f);
 const allowed={...person,sub:subject,scopes:[...person.scopes,'acl:media:read']};
 it('enables publication only with distinct keys, the exact nightly person and a write scope',async()=>{
  const storageKey='unit-test-only-storage-key',storageWriteKey='unit-test-only-write-key';
  const configWith=(write:string)=>({PORTAL_DEVICE_TRANSFER_CONFIG:JSON.stringify({v:1,origin:portalOrigin,bindings:[
   {...binding,scope:portalScope,media:{subject,storageKey,storageWriteKey:write}},
  ]})});
  for(const key of [storageKey,'short','spaces in write key'])expect(()=>transferConfig(tenant,configWith(key))).toThrow();
  const writeEnv=configWith(storageWriteKey);
  expect(transferConfig(tenant,writeEnv).media?.storageWriteKey).toBe(storageWriteKey);
  const headers={...scopeHeaders,'X-Device-Context':createHash('sha256')
   .update(JSON.stringify([subject,transferConfig(tenant,writeEnv).digest])).digest('hex')};
  const writeCall=(transport:typeof fetch,op='history-owner',body:unknown={action:'catalog',payload:{page:0}})=>
   deviceTransferServer(request(op,body,headers,portalOrigin),portalSession,writeEnv,transport);
  const writable={...allowed,scopes:[...allowed.scopes,'acl:media:write']};
  const withoutRun=owner(writable);
  expect((await writeCall(withoutRun)).status).toBe(403);
  expect(withoutRun).toHaveBeenCalledTimes(1);
  const principal='axfR8uEsQkf4vOblY6RA8ncDfYEt6zOg9KE5RdiYwpY.T-NC4v4af5uO5-tKfA-eFivOM1drMV7Oy7ZAaDe_UfU';
  const run=vi.spyOn(nightly,'nightlyContext').mockReturnValue({
   binding:{run:'unit-portal-device-transfer',scope:{suite:'portal-device-transfer',tenant,subject,identities:{sea:[principal]}}},grant:'unit-test',
  } as ReturnType<typeof nightly.nightlyContext>);
  try{
   const readOnly=owner(allowed);
   expect((await writeCall(readOnly)).status).toBe(403);
   expect(readOnly).toHaveBeenCalledTimes(1);
   const f=owner(writable);
   const result=await writeCall(f,'config',{});
   expect(result.status).toBe(200);
   expect(await result.json()).toMatchObject({history:true,fixture:{owner:principal,objects:{file:expect.stringMatching(/^media_p_/),qr:expect.stringMatching(/^media_p_/)}}});
   f.mockResolvedValueOnce(Response.json(writable)).mockResolvedValueOnce(Response.json({principal}));
   expect((await writeCall(f)).status).toBe(200);
   expect(f.mock.calls.at(-1)?.[0]).toBe('https://edge.example/api/v1/acl/sociacl/media/owner/catalog');
  }finally{run.mockRestore();}
 });
 it('refuses a browser without an active nightly grant before fetching media',async()=>{
  const fetcher=owner(allowed);
  expect((await call(fetcher)).status).toBe(403);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('fetches only the ciphertext digest authorized by the ACL under the active person',async()=>{
  // Substitute only the already-admitted nightly context and the two owner transports.
  const run=vi.spyOn(nightly,'nightlyContext').mockReturnValue({
   binding:{scope:{suite:'portal-device-transfer',tenant,subject}},grant:'unit-test',
  } as ReturnType<typeof nightly.nightlyContext>);
  try{
   const fetcher=owner(allowed).mockResolvedValueOnce(Response.json(allowed))
    .mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(new Response(encrypted,{headers:{'Content-Type':'application/octet-stream',
     'Content-Length':String(encrypted.length),ETag:'"'+sha256+'"'}}));
   const response=await call(fetcher);
   expect(response.status).toBe(200);
   expect(await response.json()).toEqual({grant,ciphertext:encrypted.toString('base64')});
   expect(fetcher.mock.calls[1][0]).toBe('https://edge.example/api/v1/acl/sociacl/media/read-wrap');
   expect(fetcher.mock.calls[1][1]?.headers).toMatchObject({Authorization:'Bearer tenant.token'});
   expect(fetcher.mock.calls[2][0]).toBe('https://edge.example/api/v1/storage/media/payloads/'+object+'/ciphertext/'+sha256);
   expect(fetcher.mock.calls[2][1]?.headers).not.toHaveProperty('Authorization');
   const missingScope=owner({...allowed,scopes:person.scopes});
   expect((await call(missingScope)).status).toBe(403);
   expect(missingScope).toHaveBeenCalledTimes(1);
   const foreign=owner(allowed).mockResolvedValueOnce(Response.json(allowed))
    .mockResolvedValueOnce(Response.json({...grant,context:{...context,object:object.replace(/2$/,'3')}}));
   expect((await call(foreign)).status).toBe(503);
   expect(foreign).toHaveBeenCalledTimes(2);
  }finally{run.mockRestore();}
 });
});
