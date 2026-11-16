// @vitest-environment node
import {it,expect,vi} from 'vitest';
import type {StoredIdentity} from './storage';
import {transferRequest,createTransferClient} from './client';
const mocked=vi.hoisted(()=>({open:vi.fn(),state:vi.fn(),read:vi.fn()}));
vi.mock('./storage',async original=>({...await original<typeof import('./storage')>(),openStored:mocked.open,readStored:mocked.read}));
vi.mock('acl-sea-device-authority',()=>({createAuthority:()=>({keyringState:mocked.state,close:vi.fn()})}));
const person={tenant:'tenant',subject:'person',token:'tenant-token',current:()=>true};
const scope={sourceOrigin:'https://portal.example',destinationOrigin:'https://portal.example',application:'hyperme.sh',tenant:'tenant',audience:'portal'};
it('does not accept an owner response after account change or rejected login',async()=>{
 let current=true;const f=vi.fn<typeof fetch>().mockImplementation(async()=>{current=false;return Response.json({scope});});
 await expect(transferRequest({...person,current:()=>current},'config',{},new AbortController().signal,undefined,f)).rejects.toThrow();
 await expect(transferRequest(person,'config',{},new AbortController().signal,undefined,async()=>new Response(null,{status:401}))).rejects.toThrow();
 expect(f.mock.calls[0][1]?.headers).toMatchObject({'X-Tenant-ID':'tenant',Authorization:'Bearer tenant-token'});
});
it('failed owner binding leaves the durable keyring intact and wipes opened bytes',async()=>{
 const bytes=new Uint8Array([1,2,3]),row={context:'context',binding:{scope,identity:{principal:'public',pub:'signing',epub:'encryption',rotationSeq:0}}};
 mocked.open.mockResolvedValue({keyring:bytes,capability:'a'.repeat(43)});mocked.read.mockResolvedValue(row);mocked.state.mockRejectedValue(Error('owner authentication failed'));
 const client=createTransferClient(person,{context:'context',subject:'person',scope},vi.fn());
 await expect(client.activate(row as StoredIdentity)).rejects.toThrow();expect(bytes).toEqual(new Uint8Array(3));expect(await client.saved()).toBe(row);client.dispose();await expect(client.saved()).rejects.toThrow();
});
