// @vitest-environment node
import {test,expect,vi} from 'vitest';
import {createExperimentSessionObserver, type SessionMeasurementRow} from './experiment-session-observer';
const tenant='12345678-1234-4234-8234-123456789abc',action='22345678-1234-4234-8234-123456789abc';
const binding={relayOrigin:'https://relay.example',relaySecret:'a'.repeat(64),experiment:'workspace-welcome',variants:['control','welcome'],tenant,sampleEvery:1};
const input=()=>({variant:'welcome',operation:'portal-network-session' as const,body:JSON.stringify({tenant_id:tenant}),bearer:'native-token',current:()=>true});
test('disabled and unsampled session observers never send credentials',async()=>{
 const transport=vi.fn(),publish=vi.fn();
 expect(await createExperimentSessionObserver().exchange(input())).toBeNull();
 const observer=createExperimentSessionObserver({enabled:true,binding:{...binding,sampleEvery:2},createAction:()=>action.slice(0,-1)+'d',transport,publish});
 expect(await observer.exchange(input())).toBeNull();expect(transport).not.toHaveBeenCalled();expect(publish).not.toHaveBeenCalled();
});
test('native POST is preserved, while measurements exclude bearer and tenant',async()=>{
 const publish=vi.fn((_rows:readonly SessionMeasurementRow[])=>true);
 const observer=createExperimentSessionObserver({enabled:true,binding,createAction:()=>action,publish,transport:async(url,init)=>{
  expect(url).toBe('https://relay.example/v1/observe');expect(init?.body).toBe(input().body);
  const headers=new Headers(init?.headers);expect(headers.get('x-experiment-session-bearer')).toBe('native-token');expect(headers.get('authorization')).toBe('Bearer '+binding.relaySecret);
  expect(Object.keys(JSON.parse(headers.get('x-experiment-attribution')!)).sort()).toEqual(['action','experiment','issued','operation','variant']);
  return new Response('available',{status:200,headers:{'x-experiment-action':action,'set-cookie':'secret'}});
 }});
 const response=await observer.exchange(input());expect(response?.status).toBe(200);expect(response?.headers.has('set-cookie')).toBe(false);
 const rows=publish.mock.calls[0][0];expect(rows).toHaveLength(3);expect(JSON.stringify(rows)).not.toContain(tenant);expect(JSON.stringify(rows)).not.toContain('native-token');expect(rows[2].Metric).toBe('session_failure_rate');expect(rows[2].Value).toBe(0);
});
test('foreign scope, changed authority and missing acknowledgement cannot publish',async()=>{
 const publish=vi.fn((_rows:readonly SessionMeasurementRow[])=>true),transport=vi.fn(async()=>new Response('',{headers:{'x-experiment-action':'wrong'}}));
 const observer=createExperimentSessionObserver({enabled:true,binding,createAction:()=>action,publish,transport});
 await expect(observer.exchange({...input(),body:JSON.stringify({tenant_id:action})})).rejects.toThrow();
 await expect(observer.exchange({...input(),current:()=>false})).rejects.toThrow();expect(transport).not.toHaveBeenCalled();
 await expect(observer.exchange(input())).rejects.toThrow();expect(transport).toHaveBeenCalledOnce();expect(publish).not.toHaveBeenCalled();
});
test('acknowledged authorization refusals suppress rows before fallible body reads',async()=>{
 for(const status of [401,403]){
  const publish=vi.fn(()=>true),refused=vi.fn();
  const observer=createExperimentSessionObserver({enabled:true,binding,createAction:()=>action,publish,transport:async()=>new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(65537));}}),{status,headers:{'x-experiment-action':action}})});
  await expect(observer.exchange({...input(),refused})).rejects.toThrow();expect(refused).toHaveBeenCalledOnce();expect(publish).not.toHaveBeenCalled();
 }
});
test('unsuccessful sessions count independently of server-error classification',async()=>{
 for(const status of [200,422,429,500]){
  const publish=vi.fn((_rows:readonly SessionMeasurementRow[])=>true);
  const observer=createExperimentSessionObserver({enabled:true,binding,createAction:()=>action,publish,transport:async()=>new Response('{}',{status,headers:{'x-experiment-action':action}})});
  expect((await observer.exchange(input()))?.status).toBe(status);
  const rows=publish.mock.calls[0][0];expect(rows.find(r=>r.Metric==='session_failure_rate')?.Value).toBe(status>=400?1:0);
  expect(rows.find(r=>r.Metric==='error_rate')?.Value).toBe(status>=500?1:0);
 }
});
