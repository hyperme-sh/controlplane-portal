import { portalSecret } from "../portal-secret";
import {createHash} from 'node:crypto';
import type {Scope} from 'sea-device-link';
import {parsePrincipalId} from 'sociacl-ids';
import {exact,publicScope} from './public';
type MediaConfig={subject:string;storageKey:string;storageWriteKey?:string;fixturePrincipal?:string};
export type TransferConfig={origin:string;scope:Scope;auth:string;acl:string;me:string;digest:string;media?:MediaConfig};
export function transferConfig(tenant:string,env:Record<string,string|undefined>):TransferConfig{
 const raw=portalSecret("portal_device_transfer", env);if(!raw||raw.length>32768)throw Error('Device transfer unavailable');
 const value=JSON.parse(raw);
 if(!exact(value,'v origin bindings')||value.v!==1||typeof value.origin!=='string'||new URL(value.origin).origin!==value.origin||!value.origin.startsWith('https://')||!Array.isArray(value.bindings)||!value.bindings.length||value.bindings.length>16)throw Error('Device transfer unavailable');
 const seen=new Set<string>();
 for(const b of value.bindings){
  if(!(exact(b,'scope auth acl')||exact(b,'scope auth acl media'))||!publicScope(b.scope)||b.scope.application!=='hyperme.sh'||b.scope.sourceOrigin!==value.origin||b.scope.destinationOrigin!==value.origin||! /^(?!00000000-0000-0000-0000-000000000000)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(b.scope.tenant)||seen.has(b.scope.tenant))throw Error('Device transfer unavailable');
  if(b.media!==undefined&&(value.origin!=='https://portal.test.hyperme.sh'||!(exact(b.media,'subject storageKey')||exact(b.media,'subject storageKey storageWriteKey')||exact(b.media,'subject storageKey storageWriteKey fixturePrincipal'))||
    (b.media.fixturePrincipal!==undefined&&(b.scope.tenant!=='8f8e8d8c-7b6a-4a59-8c3d-2e1f0a9b8c7d'||
      typeof b.media.fixturePrincipal!=='string'||!parsePrincipalId(b.media.fixturePrincipal).ok))||
    typeof b.media.subject!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(b.media.subject)||
    typeof b.media.storageKey!=='string'||!/^[\x21-\x7e]{16,4096}$/.test(b.media.storageKey)||
    (b.media.storageWriteKey!==undefined&&(typeof b.media.storageWriteKey!=='string'||
      !/^[\x21-\x7e]{16,4096}$/.test(b.media.storageWriteKey)||b.media.storageKey===b.media.storageWriteKey))))throw Error('Device transfer unavailable');
  seen.add(b.scope.tenant);
  for(const key of ['auth','acl']){const url=new URL(typeof b[key]==='string'?b[key]:'');if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.href!==b[key])throw Error('Device transfer unavailable');}
  if(typeof b.auth!=='string'||typeof b.acl!=='string'||!b.auth.endsWith('/auth/sea-device-link/v1/')||!b.acl.endsWith('/api/v1/acl/sociacl/device-transfer/'))throw Error('Device transfer unavailable');
 }
 const b=value.bindings.find((b:{scope:Scope})=>b.scope.tenant===tenant);if(!b)throw Error('Device transfer unavailable');
 return {origin:value.origin,...b,me:b.auth.replace(/\/sea-device-link\/v1\/$/,'/me'),digest:createHash('sha256').update(JSON.stringify([value.origin,b])).digest('hex')};
}
