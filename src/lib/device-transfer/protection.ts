export type Protection={rpId:string;credentialId:string;salt:string};
export type PreparedProtection={key:CryptoKey;metadata:Protection};
export const encode=(bytes:Uint8Array)=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s).replaceAll('+','-').replaceAll('/','_').replaceAll('=', '');};
export function decode(value:string){if(typeof value!=='string'||value.length>1000000||!value||!/^[A-Za-z0-9_-]+$/.test(value))throw Error('Protection unavailable');const bytes=Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));if(encode(bytes)!==value)throw Error('Protection unavailable');return bytes;}
const buffer=(value:Uint8Array)=>new Uint8Array(value).buffer;
function result(credential:PublicKeyCredential){
 const extension=credential.getClientExtensionResults() as AuthenticationExtensionsClientOutputs&{prf?:{results?:{first?:ArrayBuffer}}};
 const value=extension.prf?.results?.first;if(!value||value.byteLength!==32)throw Error('This passkey does not support local protection');return new Uint8Array(value.slice(0));
}
async function derive(raw:Uint8Array){try{const base=await crypto.subtle.importKey('raw',buffer(raw),'HKDF',false,['deriveKey']);return await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(),info:new TextEncoder().encode('hypermesh/portal/keyring-protection/v1')},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}finally{raw.fill(0);}}
export async function unlockProtection(metadata:Protection,signal:AbortSignal):Promise<PreparedProtection>{
 if(metadata.rpId!==location.hostname)throw Error('Protection origin changed');
 const credential=await navigator.credentials.get({signal,publicKey:{rpId:metadata.rpId,challenge:buffer(crypto.getRandomValues(new Uint8Array(32))),allowCredentials:[{type:'public-key',id:buffer(decode(metadata.credentialId))}],userVerification:'required',timeout:60000,extensions:{prf:{eval:{first:buffer(decode(metadata.salt))}}} as AuthenticationExtensionsClientInputs}});
 signal.throwIfAborted();if(!credential||credential.type!=='public-key')throw Error('Protection unavailable');return {key:await derive(result(credential as PublicKeyCredential)),metadata};
}
export async function prepareProtection(signal:AbortSignal):Promise<PreparedProtection>{
 if(!globalThis.isSecureContext||!navigator.credentials?.create||!navigator.locks)throw Error('Local protection unavailable');
 const salt=crypto.getRandomValues(new Uint8Array(32)),rpId=location.hostname;
 const credential=await navigator.credentials.create({signal,publicKey:{rp:{id:rpId,name:'Hypermesh'},user:{id:buffer(crypto.getRandomValues(new Uint8Array(32))),name:'Hypermesh local identity',displayName:'Hypermesh local identity'},challenge:buffer(crypto.getRandomValues(new Uint8Array(32))),pubKeyCredParams:[{type:'public-key',alg:-7}],authenticatorSelection:{residentKey:'preferred',userVerification:'required'},timeout:60000,attestation:'none',extensions:{prf:{eval:{first:buffer(salt)}}} as AuthenticationExtensionsClientInputs}});
 signal.throwIfAborted();if(!credential||credential.type!=='public-key')throw Error('Local protection unavailable');
 const c=credential as PublicKeyCredential,metadata={rpId,credentialId:encode(new Uint8Array(c.rawId)),salt:encode(salt)};
 let raw:Uint8Array;try{raw=result(c);}catch{return unlockProtection(metadata,signal);}return {key:await derive(raw),metadata};
}
