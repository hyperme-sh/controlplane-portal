import { formatPrincipalKey, parsePrincipalId, wrapItemDekToReaders } from 'sociacl-ids';
import {
  signPrivateMediaDeletion, signPrivateMediaEpoch, signPrivateMediaFinalization, signPrivateMediaGrant,
} from 'sociacl-ids/private-media';
import { exact } from './public';
import { isMediaObject, historyCiphertextLimit } from './media';

type Pair = { pub: string; priv: string; epub: string };
type OwnerRequest = (action: string, body: Record<string, unknown>) => Promise<unknown>;
const utf8 = new TextEncoder();
const hex = (value: ArrayBuffer) =>
  Array.from(new Uint8Array(value), byte => byte.toString(16).padStart(2, '0')).join('');
const sha256 = async (value: Uint8Array<ArrayBuffer>) => hex(await crypto.subtle.digest('SHA-256', value));
const base64 = (value: Uint8Array) => btoa(String.fromCharCode(...value));

function scalar(pair: Pair) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(pair.priv)) throw Error('Invalid media signing key');
  return Uint8Array.from(atob(pair.priv.replace(/-/g, '+').replace(/_/g, '/') + '='), c => c.charCodeAt(0));
}

async function signOwnership(object: string, owner: string, issuedAt: number, pair: Pair) {
  const fields = ['sociacl-object-v2', object, owner, String(issuedAt)].map(text => utf8.encode(text));
  const input = new Uint8Array(fields.reduce((size, field) => size + 4 + field.length, 0));
  const length = new DataView(input.buffer);
  let offset = 0;
  for (const field of fields) {
    length.setUint32(offset, field.length, true);
    input.set(field, offset + 4);
    offset += 4 + field.length;
  }
  const [x, y] = pair.pub.split('.');
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, d: pair.priv },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, input));
  return { object, owner, issuedAt, sig: base64(signature).replace(/\+/g, '-').replace(/\//g, '_').replaceAll('=', '') };
}

function assertOwnerObject(object: string, owner: string) {
  const parsed = parsePrincipalId(owner);
  if (!parsed.ok || !isMediaObject(object) || !object.startsWith('media_' + formatPrincipalKey(parsed.value) + '_')) {
    throw Error('Media object differs from the approved owner');
  }
}

function accepted(value: unknown, fields = 'accepted') {
  if (!exact(value, fields) || value.accepted !== true) throw Error('Media owner declined the operation');
  return value;
}

async function seal(plaintext: Uint8Array<ArrayBuffer>, key: Uint8Array<ArrayBuffer>, tenant: string, object: string) {
  if (!plaintext.length || plaintext.length > historyCiphertextLimit - 32) throw Error('Invalid fixture content size');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const imported = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128,
    additionalData: utf8.encode(JSON.stringify(['s3rch-media-v1', tenant, object])),
  }, imported, plaintext));
  const bytes = new Uint8Array(16 + encrypted.length);
  bytes.set([0x73, 0x33, 0x6d, 1]); bytes.set(iv, 4); bytes.set(encrypted, 16);
  return { bytes, reference: { sha256: await sha256(bytes), length: bytes.length } };
}

export async function publishFixtureMedia({ object, owner, tenant, plaintext, pair, request }: {
  object: string; owner: string; tenant: string; plaintext: string; pair: Pair; request: OwnerRequest;
}) {
  assertOwnerObject(object, owner);
  const dek = crypto.getRandomValues(new Uint8Array(32)), signing = scalar(pair), clear = utf8.encode(plaintext);
  async function view() {
    const held = await request('view', { object });
    if (!exact(held, 'at fence snapshot objectVersion owner bindings') || held.owner !== owner ||
        typeof held.at !== 'number' || !Number.isSafeInteger(held.at) ||
        typeof held.fence !== 'string' || !/^[0-9a-f]{64}$/.test(held.fence) ||
        !held.bindings || typeof held.bindings !== 'object' || !(owner in held.bindings)) throw Error('Media owner view refused');
    const binding = (held.bindings as Record<string, unknown>)[owner];
    if (!binding || typeof binding !== 'object' || !('pub' in binding) || binding.pub !== pair.pub ||
        !('epub' in binding) || binding.epub !== pair.epub) throw Error('Media owner key changed');
    return { at: held.at, fence: held.fence, snapshot: held.snapshot };
  }
  try {
    const catalog = await request('catalog', { page: 0 });
    if (!exact(catalog, 'at objects nextPage principal') || catalog.principal !== owner ||
        typeof catalog.at !== 'number' || !Number.isSafeInteger(catalog.at) || catalog.at <= 0 ||
        !Array.isArray(catalog.objects) || catalog.objects.includes(object)) throw Error('Existing fixture allocation needs cleanup');
    const record = await signOwnership(object, owner, catalog.at, pair);
    const { bytes, reference } = await seal(clear, dek, tenant, object);
    const allocation = accepted(await request('allocate', record), 'object accepted');
    if (allocation.object !== object) throw Error('Media allocation changed');
    const grant = signPrivateMediaGrant({ object, owner, accessor: owner, from: catalog.at * 1000,
      until: Number.MAX_SAFE_INTEGER, stated: 1, epoch: 1, grantRevision: 1,
      itemCiphertextDigest: reference.sha256 }, signing, pair.pub);
    const initial = await view();
    accepted(await request('mutate', { object, at: initial.at, fence: initial.fence, operation: 'grant', payload: grant }));
    const epoch = await view();
    const document = signPrivateMediaEpoch({ object, previousEpoch: 0, epoch: 1, deviceId: 'portal-test-transfer',
      keyCommitment: await sha256(dek), settleWindowMs: 3600000 }, epoch.snapshot, signing, pair.pub);
    const revisionId = document.manifest.revisionId;
    const finalization = signPrivateMediaFinalization({ object, previousEpoch: 0, epoch: 1, revisionId,
      candidateRevisionIds: [revisionId], previousFinalizationId: '' }, signing, pair.pub);
    accepted(await request('mutate', { object, at: epoch.at, fence: epoch.fence, operation: 'epoch',
      payload: { document, finalization } }));
    const wrapped = await wrapItemDekToReaders(dek, { object, epoch: 1, revisionId },
      [{ account: owner, pub: pair.pub, identityPub: pair.pub, epub: pair.epub }], [owner]);
    if (!wrapped.ok) throw Error('Native fixture wrap was refused');
    const wrap = wrapped.value[0], serialized = utf8.encode(JSON.stringify({ wrap, reference }));
    const digest = await sha256(serialized), next = await view();
    const published = await request('publish-wrap', { object, at: next.at, fence: next.fence,
      metadata: { reader: owner, record: digest, digest, epoch: 1, revisionId, readerEpub: pair.epub,
        itemDigest: reference.sha256 }, wrapBase64: base64(serialized) });
    if (!exact(published, 'record digest') || published.record !== digest || published.digest !== digest) {
      throw Error('Media wrap publication was not confirmed');
    }
    accepted(await request('registration', { object, record }));
    accepted(await request('ciphertext', { object, sha256: reference.sha256, bytes: base64(bytes) }));
    return object;
  } finally { clear.fill(0); dek.fill(0); signing.fill(0); }
}

export async function retireFixtureMedia({ object, owner, tenant, pair, request }: {
  object: string; owner: string; tenant: string; pair: Pair; request: OwnerRequest;
}) {
  assertOwnerObject(object, owner);
  const existing = await request('cleanup-state', { object });
  if (exact(existing, 'accepted command cleanup') && existing.accepted === true && existing.cleanup === 'complete') return;
  const draft = await request('delete-view', { object });
  if (!exact(draft, 'at ownerPub claims') || draft.ownerPub !== pair.pub || typeof draft.at !== 'number' ||
      !exact(draft.claims, 'tenant object owner objectVersion fence issuedAt expiresAt') ||
      draft.claims.tenant !== tenant || draft.claims.object !== object || draft.claims.owner !== owner) {
    throw Error('Media deletion context differs');
  }
  const signing = scalar(pair);
  try {
    const signed = signPrivateMediaDeletion(draft.claims, signing, pair.pub);
    const deleted = accepted(await request('delete', { object, at: draft.at, proof: signed.proof }), 'accepted command cleanup');
    if (deleted.cleanup !== 'pending' || typeof deleted.command !== 'string') throw Error('Media deletion was not recorded');
    const cleaned = accepted(await request('cleanup', { object }), 'accepted command cleanup');
    if (cleaned.command !== deleted.command || cleaned.cleanup !== 'complete') throw Error('Media cleanup was not confirmed');
  } finally { signing.fill(0); }
}
