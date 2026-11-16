// @vitest-environment node
import {test,expect,vi} from 'vitest';
import {createPortalSessionExchange} from './experiment-session-exchange';
const site='https://portal.example',tenant='12345678-1234-4234-8234-123456789abc',org='22345678-1234-4234-8234-123456789abc';
const env={PORTAL_SESSION_MEASUREMENTS_ENABLED:'1',PORTAL_EXPERIMENT_ORIGIN:site,PORTAL_SESSION_GATEWAY_ORIGIN:'https://gateway.example'};
const native=()=>({accountSubject:'account',accessToken:'native-token',accessTokenExpiresAt:Date.now()+60000,expires:new Date(Date.now()+60000).toISOString()});
function request(body:unknown={tenant_id:tenant,organization_id:org},headers:Record<string,string>={}){return new Request(site+'/api/experiments/session/scoped',{method:'POST',headers:{origin:site,'content-type':'application/json',authorization:'Bearer native-token','x-tenant-id':tenant,...headers},body:JSON.stringify(body)});}
const unused=()=>{throw Error('consumer constructed');};
test('default disabled reads no configuration or credentials',async()=>{
 const exchange=createPortalSessionExchange({},unused,async()=>{throw Error('fetch');});
 expect((await exchange(request(),native())).status).toBe(404);
});
test('native scope is forwarded once to the fixed gateway, with a sanitized token reply',async()=>{
 const transport=vi.fn(async(url,init)=>{
  expect(url).toBe('https://gateway.example/auth/scoped-session');expect(init.redirect).toBe('error');expect(init.credentials).toBe('omit');
  expect(new Headers(init.headers).get('authorization')).toBe('Bearer native-token');
  expect(JSON.parse(init.body)).toEqual({tenant_id:tenant,organization_id:org});
  return Response.json({access_token:'scoped-token',expires_in:60,private:'hidden'});
 });
 const response=await createPortalSessionExchange(env,unused,transport)(request(),native());
 expect(response.status).toBe(200);expect(await response.json()).toEqual({access_token:'scoped-token',expires_in:60,token_type:'Bearer'});expect(transport).toHaveBeenCalledTimes(1);
});
test('forged browser authority, marked sessions and malformed scope never reach the gateway',async()=>{
 const transport=vi.fn();const exchange=createPortalSessionExchange(env,unused,transport);
 for(const [req,session,status] of [
  [request(undefined,{origin:'https://foreign.example'}),native(),403],
  [request(undefined,{authorization:'Bearer other'}),native(),401],
  [request(),{...native(),nightly_run:'marked'},401],
  [request({tenant_id:tenant,organization_id:org,target:'https://foreign.example'}),native(),400],
  [request(undefined,{'x-tenant-id':org}),native(),400],
  [request(),{...native(),accessTokenExpiresAt:0},401],
 ] as const)expect((await exchange(req,session)).status).toBe(status);
 expect(transport).not.toHaveBeenCalled();
});
test('sampled failures do not retry directly or disclose native credentials',async()=>{
 const direct=vi.fn();const scope=vi.fn(async()=>{throw Error('native-token');});
 const exchange=createPortalSessionExchange({...env,PORTAL_MEASUREMENTS_ENABLED:'1',PORTAL_EXPERIMENTS_ENABLED:'1'},()=>({sessionScope:scope}) as never,direct);
 const response=await exchange(request(),native());expect(response.status).toBe(503);expect(await response.text()).not.toContain('native-token');expect(direct).not.toHaveBeenCalled();expect(scope).toHaveBeenCalledOnce();
});
test('expiry during response reading blocks token delivery; native refusals preserve status',async()=>{
 const session=native();
 const exchange=createPortalSessionExchange(env,unused,async()=>new Response(new ReadableStream({start(controller){session.accessTokenExpiresAt=0;controller.enqueue(new TextEncoder().encode('{"access_token":"scoped","expires_in":60}'));controller.close();}})));
 expect((await exchange(request(),session)).status).toBe(401);
 expect((await createPortalSessionExchange(env,unused,async()=>new Response('private',{status:403}))(request(),native())).status).toBe(403);
});
test('unavailable optional consumer construction executes the fixed gateway once',async()=>{
 const direct=vi.fn(async()=>Response.json({access_token:'native-scope',expires_in:60}));
 const exchange=createPortalSessionExchange({...env,PORTAL_MEASUREMENTS_ENABLED:'1',PORTAL_EXPERIMENTS_ENABLED:'1'},unused,direct);
 expect((await exchange(request(),native())).status).toBe(200);expect(direct).toHaveBeenCalledOnce();
});
