// @vitest-environment node
import {createManualExperimentClient} from './experiment-telemetry';
import {createExperimentOutbox} from './experiment-outbox';
import {it as test} from 'vitest';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {decodeJwt} from 'jose';
import {createNightlyAuthority,nightlyContext,nightlyClaim,requireNightlyScope,nightlyGrantCookie,requireNightlySuite} from './nightly-run';
import {createExperimentPrivacy} from './experiment-privacy';

const scope={suite:'flags-portal-browser',subject:'11111111-1111-4111-8111-111111111111',tenant:'22222222-2222-4222-8222-222222222222',organization:'',realm:'controlplane',issuer:'https://auth.test.hyperme.sh/realms/controlplane',clients:['controlplane-frontend'],origins:['https://portal.test.hyperme.sh','https://test.hyperme.sh'],identities:{sea:[]}};
const config={version:1,owner:'portal',origin:'https://portal.test.hyperme.sh',authOrigin:'https://api.test.hyperme.sh',ownerKey:'a'.repeat(64),controllerKey:'b'.repeat(64),scopes:{[scope.suite]:scope}};
// Transport/registry are substituted here; actual registry transitions have Auth contracts.
function fixture(){
  const calls:Record<string,unknown>[]=[],state={active:true,run:'123-1-'+scope.suite};
  const transport:typeof fetch=async(url,init)=>{
    assert.equal(url,config.authOrigin+'/auth/nightly-run/v1/command');assert.equal(init?.redirect,'error');assert.equal(init?.cache,'no-store');
    const raw=String(init?.body),body=JSON.parse(raw);calls.push(body);
    assert.equal(new Headers(init?.headers).get('X-Nightly-Owner-Signature'),createHmac('sha256',Buffer.from(config.ownerKey,'hex')).update(raw).digest('hex'));
    const base={version:1,owner:'portal',run:state.run,generation:'c'.repeat(64)};
    if(body.action==='admit')return state.active?Response.json({...base,scope,operation:'33333333-3333-4333-8333-333333333333'}):Response.json({}, {status:409});
    if(body.action==='verify')return state.active?Response.json({...base,active:true}):Response.json({}, {status:409});
    if(body.action==='complete')return Response.json({...base,operation:body.operation,completed:true});
    return Response.json({...base,phase:'terminal',terminal_verified:true});
  };
  const authority=createNightlyAuthority(config,transport);
  const request=(cookie=true)=>new Request(config.origin+'/api/experiments',{headers:cookie?{Cookie:nightlyGrantCookie+'='+'d'.repeat(64)}:{}});
  return {calls,state,authority,request};
}
test('native response finishes before completion; absent grants never dispatch',async()=>{
  const f=fixture();let called=false;
  assert.equal((await f.authority.request(f.request(false),async()=>{called=true;return Response.json({});})).status,409);
  assert.equal(called,false);assert.equal(f.calls.length,0);
  const response=await f.authority.request(f.request(),async()=>{
    assert.equal(nightlyContext()?.binding.run,f.state.run);assert.deepEqual(f.calls.map(v=>v.action),['admit']);
    return Response.json({native:true});
  });
  assert.equal(response.status,200);assert.deepEqual(f.calls.map(v=>v.action),['admit','complete']);assert.equal(nightlyContext(),undefined);
});
test('native errors and incomplete remote acknowledgement retain admission',async()=>{
  const f=fixture();assert.equal((await f.authority.request(f.request(),async()=>{throw Error('uncertain');})).status,409);
  assert.deepEqual(f.calls.map(v=>v.action),['admit']);
  assert.equal((await f.authority.request(f.request(),async()=>Response.json({}, {status:503}))).status,409);
  assert.deepEqual(f.calls.map(v=>v.action),['admit','admit']);
});
test('real signed consent retains original run and cannot be relabelled by successor grant',async()=>{
  const f=fixture();
  const session=createExperimentPrivacy({tenant:scope.tenant,origin:config.origin,secret:Buffer.from('e'.repeat(64),'hex')});
  let cookie='';
  assert.equal((await f.authority.request(f.request(),async()=>{
    cookie=(await session.consent()).split(';')[0];
    const token=cookie.slice(cookie.indexOf('=')+1);
    assert.deepEqual(decodeJwt(token).nightly_run,{run:f.state.run,generation:'c'.repeat(64)});
    assert.ok(await session.privacy(cookie));return Response.json({});
  })).status,200);
  assert.equal(await session.privacy(cookie),null);
  f.state.run='124-1-'+scope.suite;
  assert.equal((await f.authority.request(f.request(),async()=>{
    assert.equal(await session.privacy(cookie),null);return Response.json({});
  })).status,200);
  f.state.active=false;
  assert.equal((await f.authority.request(f.request(),async()=>{throw Error('must not dispatch');})).status,409);
});
test('controller endpoint rejects browser grants and signs only exact immutable scope',async()=>{
  const f=fixture();const body={version:1,owner:'portal',action:'retire',run:f.state.run,generation:'c'.repeat(64),fence:2};
  const raw=JSON.stringify(body),url=config.origin+'/api/internal/nightly-run';
  const headers={'Content-Type':'application/json','X-Nightly-Controller-Signature':createHmac('sha256',Buffer.from(config.controllerKey,'hex')).update(raw).digest('hex')};
  assert.equal((await f.authority.control(new Request(url,{method:'POST',headers,body:raw}))).status,200);
  assert.equal((await f.authority.control(new Request(url,{method:'POST',headers,body:raw+' '}))).status,409);
  assert.equal((await f.authority.control(new Request(url,{method:'POST',headers:{Cookie:nightlyGrantCookie+'='+'d'.repeat(64)},body:raw}))).status,409);
  assert.equal(f.calls.length,1);
});

test('detached callbacks cannot reuse a completed request context',async()=>{
  const f=fixture();let release!:()=>void;
  const barrier=new Promise<void>(resolve=>{release=resolve;});let detached!:Promise<void>;
  await f.authority.request(f.request(),async()=>{
    detached=(async()=>{await barrier;assert.throws(()=>nightlyClaim(),/nightly-run-refused/);})();
    return Response.json({});
  });
  release();await detached;
});

test('native outbox completion waits for sink and persists original attribution',async()=>{
  const f=fixture();let value:string|null=null;let release!:()=>void,entered!:()=>void;
  const sending=new Promise<void>(r=>{entered=r;}),gate=new Promise<void>(r=>{release=r;});
  const store={async read(){return value===null?null:{value,revision:'1'};},async write(_name:string,next:string){value=next;return true;}};
  const expires=Date.now()+60000;
  const open=()=>createExperimentOutbox({store,consentId:'e'.repeat(64),retentionUntil:expires,permitted:()=>true,
    sinks:{primary:{supportedEventTypes:['experiment.exposure.v1'],async send(){entered();await gate;}}}});
  const operation=f.authority.request(f.request(),async()=>{
    const box=createExperimentOutbox({store,consentId:'e'.repeat(64),retentionUntil:expires,permitted:()=>true,
      sinks:{primary:{supportedEventTypes:['experiment.exposure.v1'],async send(){entered();await gate;}}}});
    await box.retain({event_id:'12345678-1234-4234-8234-123456789abc',event_type:'experiment.exposure.v1',
      payload:{experiment_key:'signup',variant:'control',assignment_hash:'a'.repeat(64),surface:'portal'}});
    await box.flush();return Response.json({accepted:true});
  });
  await sending;assert.equal(f.calls.some(c=>c.action==='complete'),false);
  release();assert.equal((await operation).status,200);
  assert.deepEqual(JSON.parse(value!).nightly_run,{run:f.state.run,generation:'c'.repeat(64)});
  assert.deepEqual(JSON.parse(value!).rows[0].delivered,['primary']);
  f.state.run='124-1-'+scope.suite;
  await f.authority.request(f.request(),async()=>{await assert.rejects(()=>open().active());return Response.json({});});
  await assert.rejects(()=>open().active());
});

test('foreign native tenant and unconfirmed telemetry cannot complete an admission',async()=>{
  const f=fixture();
  const denied=await f.authority.request(f.request(),async()=>{
    requireNightlyScope('99999999-9999-4999-8999-999999999999',config.origin);throw Error('must not dispatch');
  });
  assert.equal(denied.status,409);assert.equal(f.calls.some(c=>c.action==='complete'),false);
  for(const body of [{itemsReceived:1,itemsAccepted:0,errors:[{}]}, {}, {itemsReceived:1,itemsAccepted:1,errors:[]}]){
    const client=await createManualExperimentClient('InstrumentationKey=11111111-1111-4111-8111-111111111111',async()=>new Response(JSON.stringify(body),{status:200}));
    const response=await f.authority.request(f.request(),async()=>{
      await client.trackEvent({name:'experiment.exposure.v1',properties:{experiment_key:'signup',variant:'control',assignment_hash:'a'.repeat(64),surface:'portal'}});
      return new Response('{}',{status:200});
    });
    assert.equal(response.status,body.itemsAccepted===1?200:409);
  }
  assert.equal(f.calls.filter(c=>c.action==='complete').length,1);
});

test('canonical TLS termination admits while forged forwarding refuses',async()=>{
  const f=fixture(),host=new URL(config.origin).host;
  const headers={host,'x-forwarded-proto':'https',cookie:nightlyGrantCookie+'='+'d'.repeat(64)};
  const good=new Request('http://localhost:3000/api/experiments',{headers});
  assert.equal((await f.authority.request(good,async()=>new Response('{}'))).status,200);
  const bad=new Request('http://localhost:3000/api/experiments',{headers:{...headers,host:'foreign.invalid','x-forwarded-host':host}});
  assert.equal((await f.authority.request(bad,async()=>{throw Error('no dispatch');})).status,409);
});

test('an admitted flags grant cannot dispatch another product suite',async()=>{
 const f=fixture();let dispatched=false;
 const response=await f.authority.request(f.request(),async()=>{requireNightlySuite('portal-device-transfer');dispatched=true;return Response.json({});});
 assert.equal(response.status,409);assert.equal(dispatched,false);assert.deepEqual(f.calls.map(v=>v.action),['admit']);
});
