import type { ItemWrapContext } from 'sociacl-ids';
import { exact } from './public';

const mediaObject = /^media_p_[0-9a-f]{128}_[0-9a-f]{32}$/;
const digest = /^[0-9a-f]{64}$/;
const epub = /^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/;
const header = [0x73, 0x33, 0x6d, 1];
export const historyCiphertextLimit = 8192;
export const isMediaObject = (value: unknown): value is string =>
  typeof value === 'string' && mediaObject.test(value);

function isReaderContext(value: unknown, object: string): value is ItemWrapContext {
  return exact(value, 'object epoch revisionId') && value.object === object &&
    typeof value.epoch === 'number' && Number.isSafeInteger(value.epoch) && value.epoch >= 0 &&
    typeof value.revisionId === 'string' && digest.test(value.revisionId);
}

export function readMediaGrant(value: unknown, object: string) {
  if (!exact(value, 'context expiresAt readerEpub wrapBase64') || !isReaderContext(value.context, object) ||
      typeof value.readerEpub !== 'string' || !epub.test(value.readerEpub) ||
      typeof value.expiresAt !== 'number' || !Number.isSafeInteger(value.expiresAt) ||
      value.expiresAt <= Date.now() / 1000 || typeof value.wrapBase64 !== 'string' || value.wrapBase64.length > 87384 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(value.wrapBase64)) throw Error('Media authorization expired or invalid');
  const bytes = Uint8Array.from(atob(value.wrapBase64), c => c.charCodeAt(0));
  if (btoa(String.fromCharCode(...bytes)) !== value.wrapBase64) throw Error('Invalid media wrap encoding');
  const payload: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!exact(payload, 'wrap reference') || !exact(payload.reference, 'sha256 length') ||
      typeof payload.reference.sha256 !== 'string' || !digest.test(payload.reference.sha256) ||
      typeof payload.reference.length !== 'number' || !Number.isSafeInteger(payload.reference.length) ||
      payload.reference.length < 33 || payload.reference.length > historyCiphertextLimit ||
      !exact(payload.wrap, 'epoch object revisionId scope target targetId wrappedKey') ||
      payload.wrap.object !== object || payload.wrap.epoch !== value.context.epoch ||
      payload.wrap.revisionId !== value.context.revisionId || payload.wrap.targetId !== value.readerEpub) {
    throw Error('Invalid media wrap');
  }
  return { context: value.context, expiresAt: value.expiresAt, wrap: payload.wrap,
    reference: { sha256: payload.reference.sha256, length: payload.reference.length } };
}

export async function decryptHistory(
  ciphertext: Uint8Array, sha256: string, dek: Uint8Array, tenant: string, object: string,
): Promise<Uint8Array> {
  const bytes = new Uint8Array(ciphertext);
  if (bytes.length < 33 || bytes.length > historyCiphertextLimit || !isMediaObject(object) ||
      !digest.test(sha256) || dek.length !== 32 || header.some((byte, i) => bytes[i] !== byte)) {
    throw Error('Invalid media ciphertext');
  }
  const actual = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== sha256) throw Error('Media ciphertext differs from the authorized grant');
  const raw = new Uint8Array(dek);
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']).finally(() => raw.fill(0));
  return new Uint8Array(await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: bytes.subarray(4, 16), tagLength: 128,
    additionalData: new TextEncoder().encode(JSON.stringify(['s3rch-media-v1', tenant, object])),
  }, key, bytes.subarray(16)));
}
