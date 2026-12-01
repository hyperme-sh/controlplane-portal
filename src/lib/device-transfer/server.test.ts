// @vitest-environment node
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

it.each(['history', 'history-owner'])('keeps run-only media unavailable for %s', async operation => {
 const fetcher = owner({...person, scopes: [...person.scopes, 'acl:media:read', 'acl:media:write']});
 const configured = await deviceTransferServer(request(), session, env, fetcher);
 const {context, history} = await configured.json();
 expect(history).toBe(false);
 fetcher.mockClear();
 expect((await deviceTransferServer(request(operation, {}, {'X-Device-Context': context}), session, env, fetcher)).status).toBe(403);
 expect(fetcher).toHaveBeenCalledTimes(1);
});
