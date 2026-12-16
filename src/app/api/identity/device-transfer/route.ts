import {auth} from '@/auth';
import {deviceTransferServer} from '@/lib/device-transfer/server';
import {withSessionCookiePolicy} from '@/lib/session-cookie-policy';
import type {NextRequest} from 'next/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const handle=auth(request=>deviceTransferServer(request,request.auth));
export const POST=withSessionCookiePolicy(async(request:NextRequest)=>{
 const response=await (await handle)(request,{params:Promise.resolve({})});if(!(response instanceof Response))throw Error('Missing response');return response;
});
