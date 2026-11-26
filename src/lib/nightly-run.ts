import {matchesRequestOrigin} from './experiment-origin';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHmac, timingSafeEqual } from 'node:crypto';

export type NightlyScope = {suite:string;subject:string;tenant:string;organization:string;realm:string;issuer:string;clients:string[];origins:string[];identities:{sea:string[]}};
export type NightlyBinding = {version:1;owner:string;run:string;generation:string;scope:NightlyScope;operation:string};
type Config = {version:1;owner:'hypermesh'|'portal'|'s3rch';origin:string;authOrigin:string;ownerKey:string;controllerKey:string;scopes:Record<string,NightlyScope>};
export type NightlyAuthority = {owner:string;admit(grant:string):Promise<NightlyBinding>;active(binding:Pick<NightlyBinding,'run'|'generation'>):Promise<void>;complete(binding:NightlyBinding):Promise<void>;control(request:Request):Promise<Response>;request(request:Request,work:()=>Promise<Response>):Promise<Response>};
type Context = {binding:NightlyBinding;grant:string;authority:NightlyAuthority;closed:boolean};
const current = new AsyncLocalStorage<Context>();
const testTenantSwitch = new AsyncLocalStorage<string>();
const hex = /^[a-f0-9]{64}$/, run = /^[0-9]{1,20}-[0-9]{1,20}-[a-z0-9-]{1,70}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const nightlyGrantCookie = '__Host-nightly-run-grant';
function requireValue(value:unknown):asserts value {if(!value)throw Error('nightly-run-refused');}
function exact(value:unknown,fields:string):value is Record<string,unknown> {
  return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join()===fields.split(' ').sort().join();
}
function canonical(value:unknown):string {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value && typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical((value as Record<string,unknown>)[k])).join(',')+'}';
  return JSON.stringify(value);
}
function validScope(value:unknown):value is NightlyScope {
  if(!exact(value,'suite subject tenant organization realm issuer clients origins identities'))return false;
  const s=value as unknown as NightlyScope;
  return typeof s.suite==='string' && /^(flags-(hypermesh|portal|s3rch)-browser|(portal|s3rch)-device-transfer)$/.test(s.suite) && uuid.test(s.subject) && uuid.test(s.tenant)
    && (s.organization===''||uuid.test(s.organization)) && s.realm==='controlplane' && s.issuer==='https://auth.test.hyperme.sh/realms/controlplane'
    && ['clients','origins'].every(k=>Array.isArray(s[k as 'clients'|'origins'])&&s[k as 'clients'|'origins'].length>0&&s[k as 'clients'|'origins'].length<=8
      && s[k as 'clients'|'origins'].every(v=>typeof v==='string')&&canonical(s[k as 'clients'|'origins'])===canonical([...new Set(s[k as 'clients'|'origins'])].sort()))
    && s.clients.every(v=>/^[a-zA-Z0-9_-]{1,128}$/.test(v))
    && s.origins.every(v=>['https://portal.test.hyperme.sh','https://test.hyperme.sh','https://test.s3r.ch','https://auth.test.hyperme.sh'].includes(v))
    && exact(s.identities,'sea') && Array.isArray(s.identities.sea) && s.identities.sea.length<=8
    && s.identities.sea.every(v=>typeof v==='string'&&/^[A-Za-z0-9_.-]{16,512}$/.test(v))
    && canonical(s.identities.sea)===canonical([...new Set(s.identities.sea)].sort());
}
function config(value:unknown):Config {
  requireValue(exact(value,'version owner origin authOrigin ownerKey controllerKey scopes'));
  const c=value as unknown as Config;
  requireValue(c.version===1&&['hypermesh','portal','s3rch'].includes(c.owner)&&hex.test(c.ownerKey)&&hex.test(c.controllerKey)&&c.ownerKey!==c.controllerKey);
  const origins={hypermesh:'https://test.hyperme.sh',portal:'https://portal.test.hyperme.sh',s3rch:'https://test.s3r.ch'};
  requireValue(c.origin===origins[c.owner]);
  const auth=new URL(c.authOrigin);requireValue(auth.protocol==='https:'&&auth.origin===c.authOrigin&&!auth.username&&!auth.password);
  requireValue(c.scopes&&typeof c.scopes==='object'&&!Array.isArray(c.scopes)&&Object.keys(c.scopes).length>0&&Object.keys(c.scopes).length<=5);
  for(const [suite,s] of Object.entries(c.scopes))requireValue(validScope(s)&&s.suite===suite&&s.origins.includes(c.origin));
  return structuredClone(c);
}
export async function nightlyBytes(body:ReadableStream<Uint8Array>|null,limit:number):Promise<Uint8Array> {
  if(!body)return new Uint8Array();const reader=body.getReader();const parts:Uint8Array[]=[];let size=0;
  let expired=false;const timer=setTimeout(()=>{expired=true;void reader.cancel().catch(()=>{});},12000);
  try {for(;;){const value=await reader.read();requireValue(!expired);if(value.done)break;size+=value.value.length;requireValue(size<=limit);parts.push(value.value);}}
  finally {clearTimeout(timer);await reader.cancel().catch(()=>{});reader.releaseLock();}
  return Buffer.concat(parts);
}
function json(value:unknown,init:ResponseInit={}) {const headers=new Headers(init.headers);headers.set('Content-Type','application/json');return new Response(JSON.stringify(value),{...init,headers});}
function signature(key:string,body:string){return createHmac('sha256',Buffer.from(key,'hex')).update(body).digest('hex');}

export function createNightlyAuthority(input:unknown,transport:typeof fetch=fetch):NightlyAuthority {
  const c=config(input);
  async function command(value:Record<string,unknown>) {
    const body=JSON.stringify({version:1,owner:c.owner,...value});requireValue(Buffer.byteLength(body)<=16384);
    const response=await transport(c.authOrigin+'/auth/nightly-run/v1/command',{method:'POST',cache:'no-store',redirect:'error',credentials:'omit',
      signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/json','X-Nightly-Owner-Signature':signature(c.ownerKey,body)},body});
    const raw=await nightlyBytes(response.body,16384);requireValue(response.status===200);
    const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    requireValue(result&&result.version===1&&result.owner===c.owner&&typeof result.run==='string'&&run.test(result.run)&&hex.test(result.generation));
    if(value.run!==undefined)requireValue(result.run===value.run&&result.generation===value.generation);
    return result as Record<string,unknown>;
  }
  const authority:NightlyAuthority={
    owner:c.owner,
    async admit(grant:string):Promise<NightlyBinding> {
      requireValue(hex.test(grant));const result=await command({action:'admit',grant});
      requireValue(exact(result,'version owner run generation scope operation')&&typeof result.operation==='string'&&uuid.test(result.operation)
        &&validScope(result.scope)&&canonical(result.scope)===canonical(c.scopes[result.scope.suite])&&typeof result.run==='string'&&result.run.endsWith('-'+result.scope.suite));
      return result as unknown as NightlyBinding;
    },
    async active(binding:Pick<NightlyBinding,'run'|'generation'>) {
      const result=await command({action:'verify',run:binding.run,generation:binding.generation});
      requireValue(exact(result,'version owner run generation active')&&result.active===true);
    },
    async complete(binding:NightlyBinding) {
      const result=await command({action:'complete',run:binding.run,generation:binding.generation,operation:binding.operation});
      requireValue(exact(result,'version owner run generation operation completed')&&result.operation===binding.operation&&result.completed===true);
    },
    async control(request:Request):Promise<Response> {
      try {
        requireValue(request.method==='POST'&&matchesRequestOrigin(request,new URL(c.origin))&&request.headers.get('content-type')?.split(';')[0]==='application/json'&&!request.headers.has('content-encoding'));
        const raw=new TextDecoder('utf-8',{fatal:true}).decode(await nightlyBytes(request.body,16384)),sig=request.headers.get('x-nightly-controller-signature');
        requireValue(sig&&hex.test(sig)&&timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(signature(c.controllerKey,raw),'hex')));
        const value=JSON.parse(raw);requireValue(value&&value.version===1&&value.owner===c.owner&&['register','status','seal','retire'].includes(value.action));
        const shape=value.action==='register'?'version owner action run generation fence grant scope':'version owner action run generation fence';
        requireValue(exact(value,shape)&&typeof value.run==='string'&&run.test(value.run)&&typeof value.generation==='string'&&hex.test(value.generation)&&typeof value.fence==='number'&&Number.isSafeInteger(value.fence)&&value.fence>0);
        if(value.action==='register')requireValue(typeof value.grant==='string'&&hex.test(value.grant)&&validScope(value.scope)&&canonical(c.scopes[value.scope.suite])===canonical(value.scope));
        const result=await command(value);
        requireValue(exact(result,'version owner run generation phase terminal_verified')&&['active','sealed','terminal'].includes(result.phase as string)
          &&result.terminal_verified===(result.phase==='terminal'));
        return json(result,{headers:{'Cache-Control':'private, no-store'}});
      }catch{return json({error:'nightly-run-refused'},{status:409,headers:{'Cache-Control':'private, no-store'}});}
    },
    async request(request:Request,work:()=>Promise<Response>):Promise<Response> {
      try {
        requireValue(matchesRequestOrigin(request,new URL(c.origin)));
        const jar=request.headers.get('cookie')??'';requireValue(jar.length<=32768);
        const values=jar.split(';').map(v=>v.trim()).filter(v=>v.startsWith(nightlyGrantCookie+'='));
        requireValue(values.length===1);const grant=values[0].slice(nightlyGrantCookie.length+1),binding=await authority.admit(grant);
        const context:Context={binding,grant,authority,closed:false};
        return await current.run(context,async()=>{
          try {
          const response=await work();requireValue(response.status>=200&&response.status<400);
          const raw=await nightlyBytes(response.body,8*1024*1024);
          await authority.complete(binding);
          return new Response(raw.length?new Uint8Array(raw).buffer:null,{status:response.status,statusText:response.statusText,headers:response.headers});
          } finally {context.closed=true;}
        });
      }catch{return json({error:'nightly-run-refused'},{status:409,headers:{'Cache-Control':'private, no-store'}});}
    },
  };
  return authority;
}

export function nightlyContext(){const c=current.getStore();requireValue(!c?.closed);return c;}
export function inTestTenantSwitch<T>(subject: string, work: () => T): T {
  return testTenantSwitch.run(subject, work);
}
export function expectedTestTenantSwitchSubject() {
  return testTenantSwitch.getStore();
}
export function nightlyClaim(){const c=nightlyContext();return c?{run:c.binding.run,generation:c.binding.generation}:undefined;}
export async function requireNightlyClaim(claim:unknown,subject?:string) {
  const c=nightlyContext();
  if(!c){requireValue(claim===undefined);return;}
  requireValue(exact(claim,'run generation')&&claim.run===c.binding.run&&claim.generation===c.binding.generation);
  if(subject!==undefined)requireValue(subject===c.binding.scope.subject);
  await c.authority.active(c.binding);
}

export function runtimeNightlyAuthority(env:Record<string,string|undefined>=process.env) {
  const raw=env.PORTAL_NIGHTLY_RUN_CONFIG;if(raw===undefined)return null;
  requireValue(Buffer.byteLength(raw)<=65536);const value=JSON.parse(raw);requireValue(value.owner==='portal');
  return createNightlyAuthority(value);
}

/** Must surround the native handler, including Auth.js cookie construction. */
export function withNightlyRequest<T extends Request,A extends unknown[]>(handler:(request:T,...args:A)=>Promise<Response>) {
  return async(request:T,...args:A):Promise<Response>=>{
    try {const authority=runtimeNightlyAuthority();return authority?await authority.request(request,()=>handler(request,...args)):await handler(request,...args);}
    catch{return json({error:'nightly-run-refused'},{status:409,headers:{'Cache-Control':'private, no-store'}});}
  };
}
/** Forward only the browser grant to the configured provider, never owner keys. */
export const nightlyProviderFetch:typeof fetch=async(input,init)=>{
  const context=nightlyContext();
  if(!context)return fetch(input,init);
  const request=new Request(input,init),url=new URL(request.url),issuer=new URL(context.binding.scope.issuer);
  requireValue(url.origin===issuer.origin && url.pathname.startsWith(issuer.pathname+'/'));
  const headers=new Headers(request.headers);headers.set('X-Nightly-Run-Grant',context.grant);
  return fetch(new Request(request,{headers,redirect:'error',cache:'no-store'}));
};

export function requireNightlyScope(tenant:string,origin:string) {
  const c=nightlyContext();
  if(c)requireValue(c.binding.scope.tenant===tenant&&c.binding.scope.origins.includes(origin));
}

export function requireNightlySuite(suite:string) {
  const c=nightlyContext();if(c)requireValue(c.binding.scope.suite===suite);
}
