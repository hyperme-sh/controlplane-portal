import {createAuthority} from 'acl-sea-device-authority';
import {createRelay} from 'auth-sea-relay';
import {reconcile,type Identity,type Scope} from 'sea-device-link';
import type {Adapters} from 'sea-device-link-ui';
import {admitKeyring,importKeyring,exportKeyring,exportCurrentPair,closeKeyring,openKeyringContent,type ImportedKeyring} from 'sociacl-ids/keyring';
import type {ItemWrapContext} from 'sociacl-ids';
import {prepareProtection,type PreparedProtection} from './protection';
import {createStorage,readStored,openStored,same,type StoredIdentity} from './storage';
import {publishFixtureMedia,retireFixtureMedia} from './media-publish';
import {decryptHistory,isMediaObject,readMediaGrant} from './media';
import {exact} from './public';
import {readBoundedIdentityJson} from './bounded-json';
export type PersonContext={tenant:string;subject:string;token:string;current:()=>boolean;fixtureAttempt?:string};
export type TransferSession={context:string;subject:string;scope:Scope;history?:boolean;fixture?:{owner:string;objects:{qr:string;file:string}}};
export async function transferRequest(person:PersonContext,operation:string,body:unknown,signal:AbortSignal,context?:string,fetcher:typeof fetch=fetch){
 if(!person.current())throw Error('Account changed');
 const r=await fetcher('/api/identity/device-transfer',{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+person.token,'X-Tenant-ID':person.tenant,...(context?{'X-Device-Context':context}:{}),...(person.fixtureAttempt?{'X-Device-Fixture-Attempt':person.fixtureAttempt}:{})},body:JSON.stringify({operation,body})});
 if(!person.current()||!r.ok||r.redirected)throw Error('Device transfer unavailable');
 const value=await readBoundedIdentityJson(r,operation==='config'?8192:operation==='relay'?710000:4*1024*1024,signal);if(!person.current())throw Error('Account changed');return value;
}
export async function loadTransferSession(person:PersonContext,signal:AbortSignal){const v=await transferRequest(person,'config',{},signal) as TransferSession;
 if(!v||v.subject!==person.subject||typeof v.context!=='string'||!/^[a-f0-9]{64}$/.test(v.context)||v.scope.tenant!==person.tenant||v.scope.sourceOrigin!==location.origin||v.scope.destinationOrigin!==location.origin)throw Error('Account changed');return v;}
export function createTransferClient(person:PersonContext,session:TransferSession,onSaved:()=>void){
 const abort=new AbortController();let disposed=false,protection:PreparedProtection|undefined,capability:string|undefined,source:Uint8Array|undefined,identity:Identity|undefined,active:ImportedKeyring|undefined;
 const current=()=>!disposed&&!abort.signal.aborted&&person.current();const guard=()=>{if(!current())throw Error('Account changed');};
 const request=(operation:string,body:unknown)=>transferRequest({...person,current},operation,body,abort.signal,session.context);
 const authority=createAuthority({scope:session.scope,request});
 const storage=createStorage({context:session.context,current,protection:()=>protection,capability:()=>capability});
 const relays=new Set<ReturnType<typeof createRelay>>();
 const relay=(role:'sender'|'receiver',id:string,cap:string)=>{guard();const value=createRelay({scope:session.scope,session:id,role,capability:cap,request:async call=>({status:200,body:await request('relay',call) as {v:1;result:unknown}})});relays.add(value);return value;};
 async function validated(row:StoredIdentity){guard();if(row.context!==session.context||!same(row.binding.scope,session.scope))throw Error('Account changed');const opened=await openStored(row,abort.signal);
  try{const state=await authority.keyringState(row.binding.identity);guard();return {handle:importKeyring(opened.keyring,row.binding.identity,state),state};}finally{opened.keyring.fill(0);}}
 const adapters:Adapters={scope:session.scope,authority,storage:{lookup:storage.lookup,async commit(value){await storage.commit(value);onSaved();}},
  relay({role,request,capability:cap}){if(role==='receiver')capability=cap;return relay(role,request.session,cap);},
  async prepareProtection(signal){guard();if(await readStored(session.context))throw Error('An identity is already saved');signal.throwIfAborted();const held=await prepareProtection(signal);guard();signal.throwIfAborted();protection=held;},
  async unlock(signal){guard();signal.throwIfAborted();if(source&&identity){await authority.validateKeyring(source,identity);guard();signal.throwIfAborted();return {identity,keyring:new Uint8Array(source)};}
   const row=await readStored(session.context);if(!row)throw Error('Unlock a complete existing identity first');const {handle,state}=await validated(row);try{signal.throwIfAborted();return {identity:row.binding.identity,keyring:exportKeyring(handle,state)};}finally{closeKeyring(handle);}},
 };
 async function openContent(wrap:unknown,expected:ItemWrapContext){
  guard();
  const selected=source,localIdentity=identity,unlocked=active;
  const unchanged=()=>{guard();if(selected!==source||localIdentity!==identity||unlocked!==active)throw Error('Identity changed');};
  if(unlocked){
   const {principal,pub,epub,rotationSeq}=unlocked;
   const state=await authority.keyringState({principal,pub,epub,rotationSeq});unchanged();
   exportKeyring(unlocked,state).fill(0);
  }
  const handle=unlocked??await (async()=>{
   if(!selected||!localIdentity)throw Error('Unlock the identity first');
   const state=await authority.keyringState(localIdentity);unchanged();
   return importKeyring(selected,localIdentity,state);
  })();
  try{
   const bytes=await openKeyringContent(handle,wrap,expected);
   try{unchanged();return bytes;}catch(e){bytes.fill(0);throw e;}
  }finally{if(!unlocked)closeKeyring(handle);}
 }
 async function withFixtureOwner<T>(method:'qr'|'file',work:(input:{
  object:string;owner:string;tenant:string;pair:{pub:string;priv:string;epub:string};
  request:(action:string,payload:Record<string,unknown>)=>Promise<unknown>;
 })=>Promise<T>){
  const fixture=session.fixture,selected=source,unlocked=active;
  const localIdentity=selected?identity:unlocked&&{
    principal:unlocked.principal,pub:unlocked.pub,epub:unlocked.epub,rotationSeq:unlocked.rotationSeq,
  };
  guard();if(!fixture||!localIdentity||localIdentity.principal!==fixture.owner)throw Error('Unlock the fixture source first');
  const object=fixture.objects[method];if(!isMediaObject(object))throw Error('Invalid fixture object');
  const state=await authority.keyringState(localIdentity);
  const stillSelected=()=>{guard();if(source!==selected||active!==unlocked)throw Error('Identity changed');};
  stillSelected();
  const handle=selected?importKeyring(selected,localIdentity,state):unlocked;
  if(!handle)throw Error('Unlock the fixture source first');
  try{
   const {pub,priv,epub}=exportCurrentPair(handle,state);
   return await work({object,owner:fixture.owner,tenant:session.scope.tenant,pair:{pub,priv,epub},
    request:async(action,payload)=>{stillSelected();const result=await request('history-owner',{action,payload});stillSelected();return result;},
   });
  }finally{if(selected)closeKeyring(handle);}
 }
 return {adapters,historyEnabled:session.history===true,fixture:session.fixture?.objects,
  publishHistory(method:'qr'|'file',plaintext:string){
   return withFixtureOwner(method,input=>publishFixtureMedia({...input,plaintext}));
  },
  retireHistory(method:'qr'|'file'){return withFixtureOwner(method,retireFixtureMedia);},
  async selectSource(bytes:Uint8Array){guard();source?.fill(0);source=undefined;identity=undefined;if(bytes.length>524288)throw Error('Complete keyring required');
   const material=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytes)),expected={principal:material.principal,pub:material.pub,epub:material.epub,rotationSeq:material.rotationSeq};
   const state=await authority.keyringState(expected);guard();const handle=admitKeyring(material,expected,state);try{source=exportKeyring(handle,state);identity=expected;}finally{closeKeyring(handle);}},
  async saved(){guard();const row=await readStored(session.context);guard();return row;},
  async resume(row:StoredIdentity){guard();if(row.context!==session.context||!same(row.binding.scope,session.scope))throw Error('Account changed');const opened=await openStored(row,abort.signal);let transport:ReturnType<typeof createRelay>|undefined;
   try{guard();transport=relay('receiver',row.binding.session,opened.capability);return await reconcile(row.binding,storage,transport);}finally{opened.keyring.fill(0);transport?.close();}},
  async activate(row:StoredIdentity){if(active){closeKeyring(active);active=undefined;}const checked=await validated(row);try{guard();active=checked.handle;return row.binding.identity;}catch(e){closeKeyring(checked.handle);throw e;}},
  async readHistory(object:string){
   guard();if(!session.history||!isMediaObject(object))throw Error('Invalid media object');
   const selected=source,unlocked=active;
   const response=await request('history',{object});
   if(selected!==source||unlocked!==active)throw Error('Identity changed');
   if(!exact(response,'grant ciphertext')||typeof response.ciphertext!=='string')throw Error('Invalid media response');
   const held=readMediaGrant(response.grant,object);
   const ciphertext=Uint8Array.from(atob(response.ciphertext),c=>c.charCodeAt(0));
   if(ciphertext.length!==held.reference.length)throw Error('Invalid media response');
   const dek=await openContent(held.wrap,held.context);
   try{
    const plain=await decryptHistory(ciphertext,held.reference.sha256,dek,session.scope.tenant,object);
    try{guard();if(selected!==source||unlocked!==active||held.expiresAt<=Date.now()/1000)throw Error('Media authorization expired');
     return new TextDecoder('utf-8',{fatal:true}).decode(plain);
    }finally{plain.fill(0);}
   }finally{dek.fill(0);}
  },
  dispose(){disposed=true;abort.abort();authority.close();for(const value of relays)value.close();relays.clear();source?.fill(0);source=undefined;identity=undefined;protection=undefined;capability=undefined;if(active)closeKeyring(active);active=undefined;},
 };
}
