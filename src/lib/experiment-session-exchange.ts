import { hasExactKeys } from "./exact-keys";
import { matchesBrowserOrigin } from './experiment-origin';
import { boundedExperimentJson, ExperimentTenantDenied } from './experiment-authority';
import type { ExperimentNativeSession } from './experiment-identity';
import type { createPortalExperimentConsumer } from './experiment-consumer';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const nonzero=(value:unknown):value is string=>typeof value==='string'&&uuid.test(value)&&value!=='00000000-0000-0000-0000-000000000000';
const headers={'Cache-Control':'private, no-store','Content-Type':'application/json','Referrer-Policy':'no-referrer'};
const refused=(status:number)=>Response.json({error:'Session exchange unavailable'},{status,headers});

/** Auth.js supplies identity. Client bodies select scope but never supply bearer authority. */
export function createPortalSessionExchange(env:Record<string,string|undefined>,
  consumer:()=>ReturnType<typeof createPortalExperimentConsumer>, fetcher:typeof fetch=fetch){
  return async(request:Request,session:ExperimentNativeSession):Promise<Response>=>{
    if(env.PORTAL_SESSION_MEASUREMENTS_ENABLED!=='1') return refused(404);
    try{
      const site=new URL(env.PORTAL_EXPERIMENT_ORIGIN??''), gateway=new URL(env.PORTAL_SESSION_GATEWAY_ORIGIN??'');
      if(site.protocol!=='https:'||gateway.protocol!=='https:'||site.origin!==env.PORTAL_EXPERIMENT_ORIGIN||
        gateway.origin!==env.PORTAL_SESSION_GATEWAY_ORIGIN||gateway.username||gateway.password||
        !matchesBrowserOrigin(request,site)||request.method!=='POST')return refused(403);
      const url=new URL(request.url),kind=url.pathname==='/api/experiments/session/scoped'?'scoped':url.pathname==='/api/experiments/session/network'?'network':null;
      if(!kind||url.search||request.headers.get('content-type')?.split(';')[0].trim()!=='application/json'||request.headers.has('content-encoding'))return refused(400);
      const current=()=>!!session&&!session.authError&&typeof session.accountSubject==='string'&&!!session.accountSubject.trim()&&
        session.accountSubject.length<=512&&!session.accountSubject.startsWith('apikey:')&&!/[\x00-\x1f\x7f]/.test(session.accountSubject)&&
        typeof session.accessToken==='string'&&/^[A-Za-z0-9._~+/=-]{1,8192}$/.test(session.accessToken)&&
        Number.isFinite(session.accessTokenExpiresAt)&&session.accessTokenExpiresAt!>Date.now()&&
        typeof session.expires==='string'&&Date.parse(session.expires)>Date.now()&&!request.signal.aborted;
      // Marked CI sessions retain their separately fenced native route.
      if(!current())return refused(401);
      if(request.headers.get('authorization')!==`Bearer ${session!.accessToken}`)return refused(401);
      const body=await boundedExperimentJson(new Response(request.body)) as Record<string,unknown>;
      if(!body||typeof body!=='object'||Array.isArray(body)||!hasExactKeys(body, kind==='scoped' ? ["organization_id", "tenant_id"] : ["tenant_id"])||
        !nonzero(body.tenant_id)||(kind==='scoped'&&!nonzero(body.organization_id))||request.headers.get('x-tenant-id')!==body.tenant_id)return refused(400);
      const tenant=body.tenant_id,serialized=JSON.stringify(body);
      const direct=async()=>{
        if(!current())throw Error('Native session expired');
        return fetcher(gateway.origin+`/auth/${kind}-session`,{method:'POST',body:serialized,
          headers:{Authorization:`Bearer ${session!.accessToken}`,'Content-Type':'application/json','X-Tenant-ID':tenant},
          cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.any([request.signal,AbortSignal.timeout(3000)])});
      };
      let admitted:ReturnType<typeof createPortalExperimentConsumer>|undefined;
      if(env.PORTAL_MEASUREMENTS_ENABLED==='1'&&env.PORTAL_EXPERIMENTS_ENABLED==='1'){
        try{admitted=consumer();}catch{ /* Optional measurement configuration is unavailable. */ }
      }
      const response=admitted
        ?await admitted.sessionScope({tenant,cookies:request.headers.get('cookie')??'',session,signal:request.signal,
          operation:kind==='scoped'?'portal-scoped-session':'portal-network-session',body:serialized},direct):await direct();
      if(!current())return refused(401);
      if(!response.ok)return refused(response.status>=400&&response.status<=599?response.status:502);
      const value=await boundedExperimentJson(response) as {access_token?:unknown;expires_in?:unknown;token_type?:unknown};
      if(!value||typeof value.access_token!=='string'||!value.access_token||value.access_token.length>16384||
        typeof value.expires_in!=='number'||!Number.isFinite(value.expires_in)||value.expires_in<=0)return refused(502);
      if(!current())return refused(401);
      return Response.json({access_token:value.access_token,expires_in:value.expires_in,token_type:'Bearer'},{headers});
    }catch(error){return refused(error instanceof ExperimentTenantDenied?403:503);}
  };
}
