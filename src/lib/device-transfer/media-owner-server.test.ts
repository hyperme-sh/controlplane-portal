// @vitest-environment node
import {createHash} from 'node:crypto';
import {describe,it,expect,vi} from 'vitest';
import {fixtureOwnerRequest,historyFixture} from './media-owner-server';

const owner='B8Iw0gtay4TidRJFz-psZiiSvPhIagGBJ6peFgSab92KtTJtD2m1twjrWVq07W72.VXew2zvL1KCoQwbgM272XDt5lJ-HO1s00bZo_utEFDolv-B53EvsNuguh65kJBnp';
const readerEpub='EMvdmXTv89JPyMx5n3blU3L_D70U-6JoVaVzTvSzgYg.B_b0CP3o9X3I7tWrxA_F1VhXpjeMuIJCtQWnOh7LN5c';
const tenant='00000000-0000-0000-0000-000000000001';
const fixture=historyFixture('unit-device-transfer',[owner]);
const object=fixture.objects.file;
const bytes=Buffer.alloc(33,7),sha256=createHash('sha256').update(bytes).digest('hex');
const context={object,epoch:1,revisionId:'1'.repeat(64)};
const grant={context,readerEpub,expiresAt:Math.floor(Date.now()/1000)+60,
 wrapBase64:Buffer.from(JSON.stringify({
  wrap:{...context,scope:'item-dek',target:'reader-epub',targetId:readerEpub,wrappedKey:'opaque'},
  reference:{sha256,length:bytes.length},
 })).toString('base64')};

function ports(){
 const read=vi.fn(async()=>grant);
 const fetcher=vi.fn<typeof fetch>(async()=>new Response(null,{status:201,headers:{ETag:'"'+sha256+'"'}}));
 return {edge:'https://edge.example',headers:{Authorization:'Bearer scoped-person'},storageWriteKey:'fixture-test-only',
  tenant,signal:new AbortController().signal,read,fetcher};
}

describe('fixture publication transport',()=>{
 it('accepts only the exact current run’s objects and allowed owner operations',async()=>{
  const options=ports();
  for(const body of [
   {action:'view',payload:{object:historyFixture('another-run',[owner]).objects.file}},
   {action:'allocate',payload:{object,owner:'another',issuedAt:1,sig:'test'}},
   {action:'mutate',payload:{object,at:1,fence:'a'.repeat(64),operation:'status',payload:{}}},
   {action:'constructor',payload:{object}},
  ])await expect(fixtureOwnerRequest(body,fixture,options)).rejects.toThrow();
  expect(options.read).not.toHaveBeenCalled();
  expect(options.fetcher).not.toHaveBeenCalled();
 });
 it('writes only bytes whose length and digest match the current ACL wrap',async()=>{
  const options=ports(),input={action:'ciphertext',payload:{object,sha256,bytes:bytes.toString('base64')}};
  await expect(fixtureOwnerRequest(input,fixture,options)).resolves.toEqual({accepted:true});
  expect(options.read.mock.calls).toHaveLength(1);
  expect(options.fetcher).toHaveBeenCalledWith(
   'https://edge.example/api/v1/storage/media/payloads/'+object+'/ciphertext/'+sha256,
   expect.objectContaining({method:'PUT',headers:expect.objectContaining({'X-Tenant-ID':tenant,'X-Media-Owner':owner})}));
  options.fetcher.mockClear();
  await expect(fixtureOwnerRequest({...input,payload:{...input.payload,bytes:Buffer.alloc(33,8).toString('base64')}},fixture,options)).rejects.toThrow();
  expect(options.fetcher).not.toHaveBeenCalled();
 });
});
