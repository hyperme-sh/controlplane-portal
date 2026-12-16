import { auth } from '@/auth';
import { createPortalExperimentConsumer } from '@/lib/experiment-consumer';
import { createPortalSessionExchange } from '@/lib/experiment-session-exchange';
import { withSessionCookiePolicy } from '@/lib/session-cookie-policy';
import { matchesBrowserOrigin } from '@/lib/experiment-origin';
import type { NextRequest } from 'next/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
let consumer:ReturnType<typeof createPortalExperimentConsumer>|undefined;
const exchange=createPortalSessionExchange(process.env,()=>consumer??=createPortalExperimentConsumer(process.env));
const handle=auth(request=>exchange(request,request.auth));
export const POST=withSessionCookiePolicy(async(request:NextRequest)=>{
  if(process.env.PORTAL_SESSION_MEASUREMENTS_ENABLED!=='1')return new Response(null,{status:404});
  try{
    if(!matchesBrowserOrigin(request,new URL(process.env.PORTAL_EXPERIMENT_ORIGIN??'')))return new Response(null,{status:403});
    const response=await (await handle)(request,{params:Promise.resolve({})});
    if(!(response instanceof Response))throw Error('Session response unavailable');
    return response;
  }catch{return new Response(null,{status:503,headers:{'Cache-Control':'private, no-store'}});}
});
