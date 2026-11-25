import {nightlyContext,requireNightlySuite} from '../nightly-run';
import {createHash} from 'node:crypto';
import {transferConfig} from './config';
import {matchesBrowserOrigin} from '../experiment-origin';
import {fixtureOwnerRequest,historyFixture} from './media-owner-server';
import {historyCiphertextLimit,isMediaObject,readMediaGrant} from './media';
import {readBoundedIdentityJson} from './bounded-json';
import {exact,sameScope,publicIdentity,publicBinding,publicRelayPayload} from './public';
export type NativeSession={accountSubject?:string;authError?:string;expires?:string;accessTokenExpiresAt?:number}|null;
const privateHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',Vary:'Cookie, Authorization, Origin'};
const reply=(status:number,body:unknown)=>Response.json(body,{status,headers:privateHeaders});
/** Native login identifies the account; Auth independently authenticates the
 * existing tenant bearer. Browser selections never establish person bindings. */
export async function deviceTransferServer(request:Request,session:NativeSession,env:Record<string,string|undefined>=process.env,fetcher:typeof fetch=fetch){
 try{
  requireNightlySuite('portal-device-transfer');
  const tenant=request.headers.get('x-tenant-id')??'',config=transferConfig(tenant,env);
  if(request.method!=='POST'||!matchesBrowserOrigin(request,new URL(config.origin)))return reply(403,{error:'unavailable'});
  if(!session||session.authError||!session.accountSubject||session.accountSubject.startsWith('apikey:')||!session.expires||Date.parse(session.expires)<=Date.now()||!Number.isFinite(Date.parse(session.expires)))return reply(401,{error:'sign-in-required'});
  const authorization=request.headers.get('authorization');if(!authorization||!/^Bearer [A-Za-z0-9._~-]{1,8192}$/.test(authorization))return reply(401,{error:'sign-in-required'});
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json'||request.headers.has('content-encoding'))return reply(415,{error:'unavailable'});
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(12000)]);
  const value=await readBoundedIdentityJson(new Response(request.body),710000,signal);
  if(!exact(value,'operation body')||typeof value.operation!=='string'||!['config','state','current','relay','history','history-owner'].includes(value.operation))return reply(400,{error:'unavailable'});
  const headers={Authorization:authorization,'X-Tenant-ID':tenant,Origin:config.origin,Accept:'application/json'};
  async function read(url:string,init:RequestInit,limit:number){const response=await fetcher(url,{...init,credentials:'omit',redirect:'error',cache:'no-store',signal});
   if(!response.ok||response.redirected||response.headers.get('content-type')?.split(';')[0]!=='application/json'){await response.body?.cancel();throw Error('Owner unavailable');}
   return readBoundedIdentityJson(response,limit,signal);
  }
  const run=nightlyContext(),authHeaders={...headers,...(run?{'X-Nightly-Run-Grant':run.grant}:{})};
  if(run&&(tenant!==run.binding.scope.tenant||session.accountSubject!==run.binding.scope.subject))throw Error('nightly-run-refused');
  const person=await read(config.me,{headers:authHeaders},32768) as {sub?:string;tenant_id?:string;scopes?:string[]};
  if(person.sub!==session.accountSubject||person.tenant_id!==tenant||!Array.isArray(person.scopes)||!['auth:device:transfer','acl:identity:transfer'].every(s=>person.scopes!.includes(s)))return reply(403,{error:'unavailable'});
  if(Date.parse(session.expires)<=Date.now())return reply(401,{error:'sign-in-required'});
  const context=createHash('sha256').update(JSON.stringify([session.accountSubject,config.digest])).digest('hex');
  const media=run&&config.media?.subject===session.accountSubject&&person.scopes.includes('acl:media:read')?config.media:undefined;
  const fixture=run&&media?.storageWriteKey&&person.scopes.includes('acl:media:write')
   ?historyFixture(run.binding.run,run.binding.scope.identities.sea):undefined;
  if(value.operation==='config'){if(!exact(value.body,''))throw Error();return reply(200,{scope:config.scope,context,subject:session.accountSubject,history:!!media,...(fixture?{fixture}:{} )});}
  if(request.headers.get('x-device-context')!==context)return reply(409,{error:'context-changed'});
  if(value.operation==='history-owner'){
   if(!fixture||!media?.storageWriteKey)return reply(403,{error:'unavailable'});
   return reply(200,await fixtureOwnerRequest(value.body,fixture,{
    edge:new URL(config.acl).origin,headers:authHeaders,tenant,signal,read,fetcher,storageWriteKey:media.storageWriteKey,
   }));
  }
  if(value.operation==='history'){
   if(!media||!run||!exact(value.body,'object')||!isMediaObject(value.body.object))return reply(403,{error:'unavailable'});
   const object=value.body.object,edge=new URL(config.acl).origin;
   const grant=await read(edge+'/api/v1/acl/sociacl/media/read-wrap',{method:'POST',
    headers:{...authHeaders,'Content-Type':'application/json'},body:JSON.stringify({object})},90000);
   const held=readMediaGrant(grant,object);
   const response=await fetcher(edge+'/api/v1/storage/media/payloads/'+object+'/ciphertext/'+held.reference.sha256,{
    credentials:'omit',redirect:'error',cache:'no-store',signal,
    headers:{'X-Api-Key':media.storageKey,'X-Tenant-ID':tenant,'Accept-Encoding':'identity'},
   });
   try{
    if(!response.ok||response.redirected||!response.body||
       response.headers.get('content-type')!=='application/octet-stream'||
       ![null,'identity'].includes(response.headers.get('content-encoding'))||
       response.headers.get('content-length')!==String(held.reference.length)||
       response.headers.get('etag')!=='"'+held.reference.sha256+'"')throw Error('Ciphertext unavailable');
    const reader=response.body.getReader(),bytes=new Uint8Array(held.reference.length);let offset=0;
    try{
     for(;;){signal.throwIfAborted();const part=await reader.read();if(part.done)break;
      if(offset+part.value.length>bytes.length||offset+part.value.length>historyCiphertextLimit)throw Error('Ciphertext too large');
      bytes.set(part.value,offset);offset+=part.value.length;
     }
    }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    if(offset!==bytes.length||createHash('sha256').update(bytes).digest('hex')!==held.reference.sha256||
       held.expiresAt<=Date.now()/1000||Date.parse(session.expires)<=Date.now())throw Error('Ciphertext unavailable');
    return reply(200,{grant,ciphertext:Buffer.from(bytes).toString('base64')});
   }finally{await response.body?.cancel().catch(()=>{});}
  }
  const body=value.body;let target:string,upstream:unknown,outgoing:Record<string,string>={...headers,'Content-Type':'application/json'},limit=4*1024*1024;
  if(value.operation==='relay'){
   if(!exact(body,'session action scope payload headers')||typeof body.session!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(body.session)||!sameScope(body.scope,config.scope)||typeof body.action!=='string'||!publicRelayPayload(body.action,body.payload,config.scope,body.session))throw Error();
   const h=body.headers;if(!exact(h,body.action==='join'?'X-Pairing-Role X-Pairing-Capability X-Pairing-Join':'X-Pairing-Role X-Pairing-Capability')||typeof h['X-Pairing-Role']!=='string'||!['sender','receiver'].includes(h['X-Pairing-Role']))throw Error();
   for(const key of Object.keys(h).filter(k=>k!=='X-Pairing-Role'))if(typeof h[key]!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(h[key]))throw Error();
   outgoing={...outgoing,...h as Record<string,string>};if(h['X-Pairing-Role']==='receiver')delete outgoing.Authorization;
   if(run)outgoing['X-Nightly-Run-Grant']=run.grant;
   target=config.auth+'sessions/'+body.session+'/'+body.action;upstream={scope:config.scope,payload:body.payload};limit=710000;
  }else{
   if(value.operation==='state'?!exact(body,'scope identity')||!sameScope(body.scope,config.scope)||!publicIdentity(body.identity):!(exact(body,'binding')||exact(body,'binding expectedRevision'))||!publicBinding(body.binding,config.scope)||(body.expectedRevision!==undefined&&(typeof body.expectedRevision!=='string'||body.expectedRevision.length>512)))throw Error();
   target=config.acl+value.operation;upstream=body;
   if(run)outgoing['X-Nightly-Run-Grant']=run.grant;
  }
  return reply(200,await read(target,{method:'POST',headers:outgoing,body:JSON.stringify(upstream)},limit));
 }catch{return reply(503,{error:'unavailable'});}
}
