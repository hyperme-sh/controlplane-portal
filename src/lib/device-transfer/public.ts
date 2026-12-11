import { hasExactKeys } from "../exact-keys";
import { parseEncryptionPublicKey, parsePrincipalId } from 'sociacl-ids';
import type { Binding, Identity, Request, Scope } from 'sea-device-link';
/** BFF allowlist: public protocol metadata and ciphertext only. Owner packages
 * remain responsible for cryptography, history and authorization validation. */
export const exact = (value: unknown, keys: string): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value) &&
  hasExactKeys(value, keys.split(' ').filter(Boolean));
const text = (value: unknown, max = 512): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value);
export const publicScope = (value: unknown): value is Scope =>
  exact(value, 'sourceOrigin destinationOrigin application tenant audience') && Object.values(value).every(s => text(s));
export const sameScope = (a: unknown, b: unknown) => publicScope(a) && publicScope(b) &&
  a.sourceOrigin === b.sourceOrigin && a.destinationOrigin === b.destinationOrigin &&
  a.application === b.application && a.tenant === b.tenant && a.audience === b.audience;
export const publicIdentity = (value: unknown): value is Identity =>
  exact(value, 'principal pub epub rotationSeq') && parsePrincipalId(value.principal).ok &&
  parsePrincipalId(value.pub).ok && parseEncryptionPublicKey(value.epub).ok &&
  integer(value.rotationSeq) && value.rotationSeq >= 0;
export const publicBinding = (value: unknown, scope: unknown): value is Binding =>
  exact(value, 'session transcript expiresAt scope identity') && text(value.session, 43) && text(value.transcript, 43) &&
  integer(value.expiresAt) && sameScope(value.scope, scope) && publicIdentity(value.identity);
const publicRequest = (value: unknown, scope: unknown, session: string): value is Request =>
  exact(value, 'v session receiverKey expiresAt scope') && value.v === 1 && value.session === session &&
  text(value.receiverKey, 87) && integer(value.expiresAt) && sameScope(value.scope, scope);
export function publicRelayPayload(action: string, value: unknown, scope: unknown, session: string) {
  if (action === 'admit' || action === 'create') return exact(value, action === 'admit' ? 'request joinHash receiverHash' : 'request joinHash') &&
    publicRequest(value.request, scope, session) && text(value.joinHash, 43) && (action !== 'admit' || text(value.receiverHash, 43));
  if (action === 'join') return exact(value, 'request senderKey identity payloadHash') && publicRequest(value.request, scope, session) &&
    text(value.senderKey, 87) && text(value.payloadHash, 43) && publicIdentity(value.identity);
  if (action === 'send') return exact(value, 'transcript iv ciphertext') && text(value.transcript, 43) && text(value.iv, 16) && text(value.ciphertext, 700000);
  if (action === 'complete') return exact(value, 'transcript mac') && text(value.transcript, 43) && text(value.mac, 43);
  return ['offer', 'receive', 'completed', 'cancel'].includes(action) && exact(value, '');
}
