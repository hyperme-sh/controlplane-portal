// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { openItemDekReaderWrap, parseObjectRecord, parsePrincipalId, verifyKeySignature } from 'sociacl-ids';
import { decryptHistory } from './media';
import { historyFixture } from './media-owner-server';
import { publishFixtureMedia } from './media-publish';

async function testPair(signingCurve = 'P-384') {
  const sign = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:signingCurve},true,['sign','verify']);
  const encryption = await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
  const signingKey = await crypto.subtle.exportKey('jwk',sign.privateKey);
  const encryptionKey = await crypto.subtle.exportKey('jwk',encryption.privateKey);
  return {pub:signingKey.x+'.'+signingKey.y,priv:signingKey.d!,epub:encryptionKey.x+'.'+encryptionKey.y,epriv:encryptionKey.d!};
}

it('publishes an ACL grant for the exact encrypted fixture, and opens its native reader key', async () => {
  const pair=await testPair(), owner=pair.pub, tenant='00000000-0000-0000-0000-000000000001';
  const {objects:{file:object}}=historyFixture('unit-portal-device-transfer',[owner]);
  const plaintext='Test-only history', at=1700000000, calls:string[]=[];
  let itemDigest='', wrapBytes='', cipherBytes='';
  const request=vi.fn(async(action:string,payload:Record<string,unknown>)=>{
    calls.push(action);
    if(action==='catalog')return {at,objects:[],nextPage:1,principal:owner};
    expect(payload.object).toBe(object);
    if (action === 'allocate') {
      const record = parseObjectRecord(payload), key = parsePrincipalId(pair.pub);
      if (!record.ok || !key.ok || !record.value.record.sig) throw Error('Invalid ACL object ownership record');
      expect(record.value.record).toMatchObject({ object, owner, issuedAt: at });
      expect(Buffer.from(record.value.record.sig, 'base64url')).toHaveLength(96);
      expect(verifyKeySignature(key.value, record.value.record.sig, record.value.bytes)).toEqual({ ok: true, value: true });
      return { object, accepted: true };
    }
    if(action==='view')return {at,fence:'a'.repeat(64),owner,objectVersion:1,bindings:{[owner]:{pub:pair.pub,epub:pair.epub}},
      snapshot:{entries:[{accessor:owner,grantRevision:1,stated:1,from:at*1000,until:Number.MAX_SAFE_INTEGER,scope:'direct',setId:'',hamState:0}]}};
    if(action==='mutate'&&payload.operation==='grant') {
      itemDigest=(payload.payload as {claims:{itemCiphertextDigest:string}}).claims.itemCiphertextDigest;
    }
    if(action==='publish-wrap') {
      const metadata=payload.metadata as {itemDigest:string;digest:string};
      expect(metadata.itemDigest).toBe(itemDigest);wrapBytes=payload.wrapBase64 as string;
      return {record:metadata.digest,digest:metadata.digest};
    }
    if(action==='ciphertext'){expect(payload.sha256).toBe(itemDigest);cipherBytes=payload.bytes as string;}
    return {accepted:true};
  });
  await expect(publishFixtureMedia({object,owner,tenant,plaintext,pair,request})).resolves.toBe(object);
  expect(calls).toEqual(['catalog','allocate','view','mutate','view','mutate','view','publish-wrap','registration','ciphertext']);
  const {wrap}=JSON.parse(Buffer.from(wrapBytes,'base64').toString());
  const key=await openItemDekReaderWrap(wrap,pair.epriv,pair.epub,{object,epoch:1,revisionId:wrap.revisionId});
  if(!key.ok)throw Error('Native fixture key did not open');
  try{
    const bytes=await decryptHistory(Buffer.from(cipherBytes,'base64'),itemDigest,key.value,tenant,object);
    expect(new TextDecoder().decode(bytes)).toBe(plaintext);
  }finally{key.value.fill(0);}
});

it('rejects a legacy signing key before any publication request', async () => {
  const pair = await testPair('P-256'), valid = await testPair();
  const { owner, objects: { file: object } } = historyFixture('unit-legacy-signing-key', [valid.pub]);
  const request = vi.fn();
  await expect(publishFixtureMedia({ object, owner, tenant: 'test', plaintext: 'test', pair, request }))
    .rejects.toThrow('Invalid media signing key');
  expect(request).not.toHaveBeenCalled();
});
