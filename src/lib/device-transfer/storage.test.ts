// @vitest-environment node
import {it,expect,vi} from 'vitest';
import {IDBFactory,IDBObjectStore} from 'fake-indexeddb';
import type {CommitInput} from 'sea-device-link';
import {createStorage,readStored,openStored} from './storage';
async function fixture(){
 const factory=new IDBFactory(),context='person-and-tenant';let current=true,time=100,checked=0,locked=false;
 const protection={key:await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),metadata:{rpId:'portal.example',credentialId:'YQ',salt:'Yg'}};
 const storage=createStorage({factory,context,current:()=>current,protection:()=>protection,capability:()=>'c'.repeat(43),now:()=>time,lock:async(_,work)=>{locked=true;try{await work();}finally{locked=false;}}});
 const binding={session:'s'.repeat(43),transcript:'t'.repeat(43),expiresAt:1000,scope:{sourceOrigin:'https://portal.example',destinationOrigin:'https://portal.example',application:'hyperme.sh',tenant:'tenant',audience:'portal'},identity:{principal:'p',pub:'signing',epub:'encryption',rotationSeq:2}};
 const value:CommitInput={binding,keyring:new Uint8Array(490000).fill(123),completion:{transcript:binding.transcript,mac:'m'.repeat(43)},signal:new AbortController().signal,beforeCommit:async()=>{expect(locked).toBe(true);checked++;return {revision:'revision',validUntil:500};}};
 return {factory,context,storage,value,protection,checked:()=>checked,change:()=>{current=false;},expire:()=>{time=501;}};
}
it('atomically saves complete encrypted bytes and completion, then reopens after reload',async()=>{const f=await fixture();await f.storage.commit(f.value);const row=await readStored(f.context,f.factory);expect(row).not.toBeNull();expect(row!.sealed).not.toContain('123,123');const opened=await openStored(row!,f.value.signal,async()=>f.protection);expect(opened.keyring).toEqual(f.value.keyring);expect(opened.capability).toBe('c'.repeat(43));expect(await f.storage.lookup(f.value.binding)).toEqual(f.value.completion);expect(f.checked()).toBe(1);expect(await readStored('different-person',f.factory)).toBeNull();});
it('permits an exact retry but refuses conflicting keys and transcripts without overwrite',async()=>{const f=await fixture();await f.storage.commit(f.value);const original=await readStored(f.context,f.factory);await f.storage.commit(f.value);await expect(f.storage.commit({...f.value,keyring:new Uint8Array([1])})).rejects.toThrow();await expect(f.storage.commit({...f.value,binding:{...f.value.binding,transcript:'other'}})).rejects.toThrow();expect(await readStored(f.context,f.factory)).toEqual(original);expect(await f.storage.lookup({...f.value.binding,session:'other'})).toBeNull();});
it('refuses expired checkpoints, cancellation and account changes without partial storage',async()=>{for(const mode of ['expired','cancelled','changed']){const f=await fixture();if(mode==='expired')f.expire();if(mode==='changed')f.change();if(mode==='cancelled')f.value.signal=AbortSignal.abort();await expect(f.storage.commit(f.value)).rejects.toThrow();expect(await readStored(f.context,f.factory)).toBeNull();}});
it('rechecks cancellation after the owner checkpoint and preserves durable import on failed unlock',async()=>{const f=await fixture(),abort=new AbortController();await expect(f.storage.commit({...f.value,signal:abort.signal,beforeCommit:async()=>{abort.abort();return {revision:'r',validUntil:500};}})).rejects.toThrow();expect(await readStored(f.context,f.factory)).toBeNull();await f.storage.commit(f.value);const row=await readStored(f.context,f.factory);await expect(openStored(row!,f.value.signal,async()=>{throw Error('passkey cancelled');})).rejects.toThrow();expect(await readStored(f.context,f.factory)).toEqual(row);});

it('rolls back cancellation after the add request and before transaction completion',async()=>{
 const f=await fixture(),abort=new AbortController(),add=IDBObjectStore.prototype.add;
 const intercepted=vi.spyOn(IDBObjectStore.prototype,'add').mockImplementation(function(this:IDBObjectStore,...args:Parameters<typeof add>){const r=add.apply(this,args);r.addEventListener('success',()=>abort.abort(),{once:true});return r;});
 try{await expect(f.storage.commit({...f.value,signal:abort.signal})).rejects.toThrow();expect(await readStored(f.context,f.factory)).toBeNull();}finally{intercepted.mockRestore();}
});
