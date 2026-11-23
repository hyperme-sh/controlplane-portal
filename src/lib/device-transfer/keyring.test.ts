// @vitest-environment node
import {it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {decryptHistory} from './media';
import {readFileSync} from 'node:fs';
import {IDBFactory} from 'fake-indexeddb';
import {formatPrincipalKey,historyState,parsePrincipalId,wrapItemDekToReaders} from 'sociacl-ids';
import {admitKeyring,exportKeyring,importKeyring,closeKeyring,validateKeyring,openKeyringContent,type KeyringState} from 'sociacl-ids/keyring';
import {Sender,Receiver,reconcile,type Binding,type Identity,type Envelope,type Completion} from 'sea-device-link';
import {createStorage,readStored,openStored} from './storage';
const fixture=(name:string)=>JSON.parse(readFileSync(new URL('../.pairing-test-vectors/'+name+'.json',import.meta.url),'utf8'));
it('transfers a complete rotated SociACL keyring through SDK and portal storage, retaining historical reads',async()=>{
 const vectors=fixture('browser-keyring'),records=fixture('records'),v=vectors.accept[1],{principal,pub,epub,rotationSeq}=v.fields,identity={principal,pub,epub,rotationSeq};let revoked=false;
 // Owner-produced public synthetic vectors, downloaded in CI only.
 const state:KeyringState=()=>{if(revoked)throw Error('revoked');return {rotations:v.rotationNames.map((name:string)=>records.accept.find((r:{name:string;input:unknown})=>r.name===name).input),context:{jwks:records.context.jwks,links:new Map(records.context.links),revocations:[],now:records.context.now,policy:records.context.policy,pinnedIss:new Set(records.context.pinnedIss),genesisEpubBindings:v.genesisBindings,history:(p,at,until)=>records.context.authenticatedAccounts.includes(p)?{ok:true,value:historyState(p,[],at,until)}:{ok:false,reason:'missing-history'}}};};
 const authority={async validateKeyring(bytes:Uint8Array,id:Identity){validateKeyring(bytes,id,state);},async current(binding:Binding){state();return {revision:'synthetic-owner',validUntil:binding.expiresAt};}};
 const source=admitKeyring(v.fields,identity,state),bytes=exportKeyring(source,state);closeKeyring(source);expect(()=>admitKeyring({...v.fields,retired:[]},identity,state)).toThrow();
 const scope={sourceOrigin:'https://portal.example',destinationOrigin:'https://portal.example',application:'hyperme.sh',tenant:'fixture',audience:'fixture'};
 const owner=parsePrincipalId(principal);if(!owner.ok)throw Error('Invalid fixture principal');
 const object='media_'+formatPrincipalKey(owner.value)+'_'+'2'.repeat(32),mediaContext={object,epoch:0,revisionId:'3'.repeat(64)};
 const fixtureText='Encrypted before device transfer',mediaKey=new Uint8Array(32).fill(9),nonce=new Uint8Array(12).fill(4);
 const encryptKey=await crypto.subtle.importKey('raw',mediaKey,'AES-GCM',false,['encrypt']);
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,
  additionalData:new TextEncoder().encode(JSON.stringify(['s3rch-media-v1',scope.tenant,object]))},
  encryptKey,new TextEncoder().encode(fixtureText));
 const ciphertext=Buffer.concat([Buffer.from([0x73,0x33,0x6d,1]),nonce,Buffer.from(encrypted)]);
 const ciphertextDigest=createHash('sha256').update(ciphertext).digest('hex');
 const historyWrap=await wrapItemDekToReaders(mediaKey,mediaContext,
  [{account:principal,pub,identityPub:pub,epub:v.fields.genesisEpub}],[principal]);
 mediaKey.fill(0);if(!historyWrap.ok)throw Error('wrap failed');
 const receiver=await Receiver.create(scope),sender=await Sender.create({request:receiver.request,expectedScope:scope,identity,keyring:bytes,authority});bytes.fill(0);
 await receiver.bind(sender.offer);sender.confirm(receiver.comparison);receiver.confirm(sender.comparison);
 let packet:Envelope|null=null,done:Completion|null=null;const transport={async send(_:string,p:Envelope){packet=p;},async receive(){return packet;},async complete(_:string,c:Completion){done=c;},async completed(){return done;}};
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),factory=new IDBFactory(),context='verified-person-context';
 const protection={key,metadata:{rpId:'portal.example',credentialId:'fixture',salt:'fixture'}};
 const storage=createStorage({context,factory,protection:()=>protection,capability:()=>'a'.repeat(43),current:()=>true,lock:async(_,work)=>work()});
 await sender.send(transport);await expect(receiver.receive({...transport,async complete(){throw Error('lost acknowledgement');}},authority,storage)).rejects.toThrow();
 const row=await readStored(context,factory);expect(row!.binding.identity.principal).toBe(principal);expect(await reconcile(sender.binding,storage,transport)).toBe(true);await sender.finish(transport);
 const restored=await openStored(row!,new AbortController().signal,async()=>protection),handle=importKeyring(restored.keyring,identity,state);restored.keyring.fill(0);
 expect(Buffer.from(exportKeyring(handle,state))).toEqual(Buffer.from(v.encodedHex,'hex'));
 const old=fixture('account-keyring').witnessed,content={epoch:0,object:old.objectId,revisionId:old.revisionId},dek=new Uint8Array(32).fill(7);
 const wrapped=await wrapItemDekToReaders(dek,content,[{account:principal,pub,identityPub:pub,epub:v.fields.genesisEpub}],[principal]);if(!wrapped.ok)throw Error('wrap failed');
 expect(await openKeyringContent(handle,wrapped.value[0],content)).toEqual(dek);await expect(openKeyringContent(handle,wrapped.value[0],{...content,epoch:9})).rejects.toThrow();
 const unwrapped=await openKeyringContent(handle,historyWrap.value[0],mediaContext);
 try{
  expect(new TextDecoder().decode(await decryptHistory(ciphertext,ciphertextDigest,unwrapped,scope.tenant,object))).toBe(fixtureText);
  await expect(decryptHistory(ciphertext,ciphertextDigest,unwrapped,'another-tenant',object)).rejects.toThrow();
  await expect(decryptHistory(ciphertext,'0'.repeat(64),unwrapped,scope.tenant,object)).rejects.toThrow();
 }finally{unwrapped.fill(0);}
 revoked=true;expect(()=>exportKeyring(handle,state)).toThrow();expect(await readStored(context,factory)).toEqual(row);closeKeyring(handle);
});
