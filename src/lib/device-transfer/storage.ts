import { hasExactKeys } from "../exact-keys";
import type {Binding,Checkpoint,Completion,CommitInput,StorageAdapter} from 'sea-device-link';
import {encode,decode,unlockProtection,type PreparedProtection,type Protection} from './protection';
export const DB='hypermesh-portal-identity',STORE='keyrings';
export const canonical=(value:unknown):string=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort((a, b) => a < b ? -1 : Number(a > b)).map(k=>[k,v[k]])):v);
export const same=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
export type StoredIdentity={version:1;context:string;binding:Binding;checkpoint:Checkpoint;completion:Completion;hash:string;protection:Protection;sealed:string};
export function openDatabase(factory:IDBFactory){return new Promise<IDBDatabase>((resolve,reject)=>{const r=factory.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'context'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('Local storage unavailable'));});}
export async function readStored(context:string,factory=globalThis.indexedDB):Promise<StoredIdentity|null>{
 const db=await openDatabase(factory);return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),r=tx.objectStore(STORE).get(context);tx.oncomplete=()=>{db.close();const row=r.result as StoredIdentity|undefined;if(row&&(row.version!==1||row.context!==context||row.completion?.transcript!==row.binding?.transcript||typeof row.sealed!=='string'||row.sealed.length>1000000)){reject(Error('Stored identity unavailable'));return;}resolve(row??null);};tx.onabort=()=>{db.close();reject(Error('Local storage unavailable'));};});
}
export async function openStored(row:StoredIdentity,signal:AbortSignal,unlock=unlockProtection){
 const held=await unlock(row.protection,signal),cipher=decode(row.sealed);signal.throwIfAborted();
 const bytes=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(cipher.slice(0,12)),additionalData:new TextEncoder().encode(canonical([row.context,row.binding]))},held.key,new Uint8Array(cipher.slice(12))));
 try{const v=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytes));if(!v||!hasExactKeys(v, ["capability", "keyring"])||typeof v.capability!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(v.capability))throw Error('Stored identity unavailable');signal.throwIfAborted();return {keyring:decode(v.keyring),capability:v.capability};}finally{bytes.fill(0);}
}
export function createStorage(input:{context:string;current:()=>boolean;protection:()=>PreparedProtection|undefined;capability:()=>string|undefined;factory?:IDBFactory;now?:()=>number;lock?:(signal:AbortSignal,work:()=>Promise<void>)=>Promise<void>}):StorageAdapter{
 const factory=()=>input.factory??globalThis.indexedDB,now=input.now??Date.now;
 const guard=(signal?:AbortSignal)=>{signal?.throwIfAborted();if(!input.current())throw Error('Account context changed');};
 const lock=input.lock??((signal,work)=>navigator.locks.request('hypermesh-keyring:'+input.context,{mode:'exclusive',signal},work));
 return {
  async lookup(binding){guard();const row=await readStored(input.context,factory());guard();return row&&same(row.binding,binding)?row.completion:null;},
  async commit(value:CommitInput){
   guard(value.signal);const held=input.protection(),capability=input.capability();if(!held||!capability)throw Error('Local protection unavailable');
   const plain=new TextEncoder().encode(JSON.stringify({keyring:encode(value.keyring),capability}));let sealed:string;
   try{const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(canonical([input.context,value.binding]))},held.key,plain));const packed=new Uint8Array(12+cipher.length);packed.set(iv);packed.set(cipher,12);sealed=encode(packed);}finally{plain.fill(0);}
   const hash=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(value.keyring))));guard(value.signal);
   await lock(value.signal,async()=>{
    guard(value.signal);const checkpoint=await value.beforeCommit();guard(value.signal);const db=await openDatabase(factory());try{guard(value.signal);}catch(e){db.close();throw e;}
    await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),r=store.get(input.context);
     const cancel=()=>{try{tx.abort();}catch{/* Commit already completed. */}};value.signal.addEventListener('abort',cancel,{once:true});
     const fresh=()=>{guard(value.signal);if(now()>=checkpoint.validUntil||now()>=value.binding.expiresAt)throw Error('Import expired');};
     r.onsuccess=()=>{try{fresh();const old=r.result as StoredIdentity|undefined;
      if(old){if(old.version!==1||!same(old.binding,value.binding)||old.hash!==hash||!same(old.completion,value.completion))throw Error('Conflicting local identity');return;}
      const row:StoredIdentity={version:1,context:input.context,binding:structuredClone(value.binding),checkpoint:structuredClone(checkpoint),completion:structuredClone(value.completion),hash,protection:structuredClone(held.metadata),sealed};
      const added=store.add(row);added.onsuccess=()=>{try{fresh();}catch{cancel();}};
     }catch{cancel();}};
     tx.oncomplete=()=>{value.signal.removeEventListener('abort',cancel);db.close();resolve();};tx.onabort=()=>{value.signal.removeEventListener('abort',cancel);db.close();reject(Error('Local import failed'));};
    });
   });
  },
 };
}
