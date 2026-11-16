import {getToken} from 'next-auth/jwt';
import {matchesBrowserOrigin,matchesRequestOrigin} from './experiment-origin';
import {nightlyContext,nightlyBytes,requireNightlyClaim} from './nightly-run';
/** Native session verification and fixed destinations; no caller-selected upstream. */
export async function nightlyApi(request:Request,fetcher:typeof fetch=fetch):Promise<Response>{
  const run=nightlyContext();if(!run)throw Error('nightly-run-refused');
  const origin=new URL('https://portal.test.hyperme.sh');
  if(!matchesRequestOrigin(request,origin)||(request.method==='POST'&&!matchesBrowserOrigin(request,origin)))throw Error('nightly-run-refused');
  const url=new URL(request.url),paths=url.searchParams.getAll('path');
  if(paths.length!==1||[...url.searchParams.keys()].some(k=>k!=='path'))throw Error('nightly-run-refused');
  const target=new URL(paths[0],'https://api.test.hyperme.sh');
  const allowed=request.method==='GET'?['/api/v1/authority/contexts','/api/v1/organizations']:request.method==='POST'?['/auth/switch-tenant','/auth/scoped-session']:[];
  if(target.origin!=='https://api.test.hyperme.sh'||!allowed.includes(target.pathname)||target.hash||target.username||target.password)throw Error('nightly-run-refused');
  if(target.pathname!=='/api/v1/organizations'&&target.search)throw Error('nightly-run-refused');
  if([...target.searchParams.keys()].some(k=>!['limit','offset'].includes(k))||[...target.searchParams.values()].some(v=>!/^\d{1,6}$/.test(v)))throw Error('nightly-run-refused');
  const secret=process.env.AUTH_SECRET;if(!secret)throw Error('nightly-run-refused');
  const token=await getToken({req:request,secret,secureCookie:true});
  if(!token||token.authError||typeof token.accessToken!=='string'||typeof token.accountSubject!=='string'||typeof token.accessTokenExpiresAt!=='number'||token.accessTokenExpiresAt<=Date.now())throw Error('nightly-run-refused');
  await requireNightlyClaim(token.nightly_run,token.accountSubject);
  if(request.headers.get('authorization')!=='Bearer '+token.accessToken)throw Error('nightly-run-refused');
  const headers:Record<string,string>={Authorization:'Bearer '+token.accessToken,'X-Nightly-Run-Grant':run.grant,Accept:'application/json'};
  const tenant=request.headers.get('x-tenant-id');
  if(target.pathname!=='/api/v1/authority/contexts'){
    if(tenant!==run.binding.scope.tenant)throw Error('nightly-run-refused');headers['X-Tenant-ID']=tenant;
  }
  let body:string|undefined;
  if(request.method==='POST'){
    if(request.headers.get('content-type')?.split(';')[0]!=='application/json'||request.headers.has('content-encoding'))throw Error('nightly-run-refused');
    const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await nightlyBytes(request.body,4096)));
    const scoped=target.pathname==='/auth/scoped-session';
    if(!value||Object.keys(value).sort().join()!==(scoped?'organization_id,tenant_id':'tenant_id')||value.tenant_id!==tenant||(scoped&&(!run.binding.scope.organization||value.organization_id!==run.binding.scope.organization)))throw Error('nightly-run-refused');
    headers['Content-Type']='application/json';body=JSON.stringify(value);
  }
  const response=await fetcher(target,{method:request.method,headers,body,redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.any([request.signal,AbortSignal.timeout(12000)])});
  if(!response.ok||response.headers.get('content-type')?.split(';')[0]!=='application/json')throw Error('nightly-run-refused');
  const raw=await nightlyBytes(response.body,1024*1024);
  return new Response(new Uint8Array(raw).buffer,{status:response.status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
}
