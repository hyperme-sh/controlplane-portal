/** Non-secret operation identities, never credentials. Routine token renewal may
 * unmount the page; account/network changes invalidate its saved continuation. */
export type CertificationIntents = {
  attempts: Record<string,string>;
  continuation: {host:string;run:string} | null;
};
type Stored = {scope:string;value:CertificationIntents};
const key="spanopticon.operator.certification-intents";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let memory:Stored|null=null;
const empty=():CertificationIntents=>({attempts:{},continuation:null});
export function certificationScope(tenant:string|null,account:string|null|undefined):string|null {
  return tenant&&account?JSON.stringify([tenant,account]):null;
}
function valid(row:unknown):row is Stored {
  if(!row||typeof row!=="object")return false;
  const r=row as Stored;
  if(typeof r.scope!=="string"||r.scope.length>2048||!r.value||typeof r.value!=="object")return false;
  const {attempts,continuation}=r.value;
  if(!attempts||typeof attempts!=="object"||Array.isArray(attempts)||Object.keys(attempts).length>100)return false;
  if(!Object.entries(attempts).every(([k,v])=>k.length<=256&&typeof v==="string"&&uuid.test(v)))return false;
  return continuation===null||Boolean(continuation&&typeof continuation.host==="string"&&continuation.host.length<=128&&typeof continuation.run==="string"&&uuid.test(continuation.run));
}
export function clearCertificationIntents():void {
  memory=null;
  if(typeof window!=="undefined")try{sessionStorage.removeItem(key);}catch{/* Private browsing can disable storage. */}
}
export function saveCertificationIntents(scope:string|null,value:CertificationIntents):void {
  if(typeof window==="undefined"||!scope)return;
  const row={scope,value};if(!valid(row))return;
  memory=row;
  try{sessionStorage.setItem(key,JSON.stringify(row));}catch{/* Memory still survives SPA token renewal. */}
}
export function loadCertificationIntents(scope:string|null):CertificationIntents {
  if(typeof window==="undefined"||!scope)return empty();
  let row:Stored|null=memory;
  try {const raw=sessionStorage.getItem(key);if(raw&&raw.length<=65536){const parsed:unknown=JSON.parse(raw);if(valid(parsed))row=parsed;}}
  catch{/* Fall back to this tab's in-memory copy. */}
  if(row?.scope===scope)return {attempts:{...row.value.attempts},continuation:row.value.continuation};
  clearCertificationIntents();const value=empty();saveCertificationIntents(scope,value);return value;
}

/** Cache ownership only, never authorization. Auth.js supplies the native
 * session; older cookies may lack accountSubject while carrying a subject-bound
 * OIDC token. Neither token nor role claims are stored in the cache. */
export function certificationAccount(session:{accountSubject?:string;accessToken?:string}|null|undefined):string|null {
  if(session?.accountSubject&&session.accountSubject.length<=512)return session.accountSubject;
  try {
    const parts=session?.accessToken?.split(".");if(!parts||parts.length!==3)return null;
    const part=parts[1].replace(/-/g,"+").replace(/_/g,"/");
    const parsed=JSON.parse(atob(part+"=".repeat((4-part.length%4)%4)));
    return typeof parsed.sub==="string"&&parsed.sub.length>0&&parsed.sub.length<=512?parsed.sub:null;
  }catch{return null;}
}
