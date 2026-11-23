import { createHash } from 'node:crypto';
import { formatPrincipalKey, parsePrincipalId } from 'sociacl-ids';
import { exact } from './public';
import { historyCiphertextLimit, readMediaGrant } from './media';

const ownerFields: Readonly<Record<string, string>> = {
  catalog: 'page',
  allocate: 'object owner issuedAt sig',
  view: 'object',
  mutate: 'object at fence operation payload',
  'publish-wrap': 'object at fence metadata wrapBase64',
  registration: 'object record',
  'delete-view': 'object',
  delete: 'object at proof',
  cleanup: 'object',
  'cleanup-state': 'object',
  ciphertext: 'object sha256 bytes',
};

export function historyFixture(run: string, identities: string[]) {
  if (identities.length !== 1) throw Error('One enrolled fixture identity is required');
  const owner = identities[0], principal = parsePrincipalId(owner);
  if (!principal.ok) throw Error('Invalid fixture public key');
  const prefix = 'media_' + formatPrincipalKey(principal.value) + '_';
  const object = (method: string) =>
    prefix + createHash('sha256').update(JSON.stringify(['portal-test-history-v1', run, method])).digest('hex').slice(0,32);
  return { owner, objects: { qr: object('qr'), file: object('file') } };
}

export async function fixtureOwnerRequest(input: unknown, fixture: ReturnType<typeof historyFixture>, options: {
  edge: string;
  headers: Record<string, string>;
  storageWriteKey: string;
  tenant: string;
  signal: AbortSignal;
  read: (url: string, init: RequestInit, limit: number) => Promise<unknown>;
  fetcher: typeof fetch;
}) {
  if (!exact(input, 'action payload') || typeof input.action !== 'string' ||
      !Object.hasOwn(ownerFields,input.action) || !exact(input.payload,ownerFields[input.action])) throw Error('Invalid media operation');
  const { action, payload } = input;
  const { edge, headers, read, signal, fetcher, storageWriteKey, tenant } = options;
  const base = edge + '/api/v1/acl/sociacl/media/';
  const json = { ...headers, 'Content-Type': 'application/json' };
  if (action === 'catalog' ? payload.page !== 0 :
      payload.object !== fixture.objects.file && payload.object !== fixture.objects.qr) throw Error('Media fixture scope differs');
  if (action === 'allocate' && payload.owner !== fixture.owner) throw Error('Media owner differs');
  if (action === 'mutate' && payload.operation !== 'grant' && payload.operation !== 'epoch') throw Error('Invalid fixture mutation');
  if (action === 'ciphertext') {
    if (typeof payload.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(payload.sha256) ||
        typeof payload.bytes !== 'string' || payload.bytes.length > Math.ceil(historyCiphertextLimit/3)*4) throw Error('Invalid fixture ciphertext');
    const bytes = Buffer.from(payload.bytes,'base64');
    if (bytes.toString('base64') !== payload.bytes || createHash('sha256').update(bytes).digest('hex') !== payload.sha256) {
      throw Error('Invalid ciphertext digest');
    }
    const object = payload.object as string;
    const grant = readMediaGrant(await read(base+'read-wrap', {
      method:'POST',headers:json,body:JSON.stringify({object}),
    },90000),object);
    if (grant.reference.sha256!==payload.sha256 || grant.reference.length!==bytes.length) throw Error('Only ACL authorized ciphertext may be uploaded');
    const response = await fetcher(edge+'/api/v1/storage/media/payloads/'+object+'/ciphertext/'+payload.sha256,{
      method:'PUT',credentials:'omit',redirect:'error',cache:'no-store',signal,
      headers:{'X-Api-Key':storageWriteKey,'X-Tenant-ID':tenant,'X-Media-Owner':fixture.owner,
        'Content-Type':'application/octet-stream','Content-Length':String(bytes.length)},
      body:new Uint8Array(bytes),
    });
    await response.body?.cancel();
    if (response.redirected||![201,204].includes(response.status)||response.headers.get('etag')!=='"'+payload.sha256+'"') {
      throw Error('Ciphertext publication was not confirmed');
    }
    return {accepted:true};
  }
  const endpoint = base+(action==='allocate'?'allocate':'owner/'+(action==='cleanup-state'?'cleanup':action));
  const request = {method:'POST',headers:json,body:JSON.stringify(payload)};
  if (action==='cleanup-state') {
    try{return await read(endpoint,request,32768);}catch{return {accepted:false};}
  }
  return read(endpoint,request,32768);
}
