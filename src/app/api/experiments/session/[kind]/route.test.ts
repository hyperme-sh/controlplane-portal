// @vitest-environment node
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
const state=vi.hoisted(()=>({calls:0,readOnly:false,session:{accountSubject:'verified'},exchange:vi.fn()}));
vi.mock('@/lib/experiment-session-exchange',()=>({createPortalSessionExchange:()=>state.exchange}));
vi.mock('@/auth',()=>({auth:(handler:(request:NextRequest&{auth:typeof state.session})=>Promise<Response>)=>async(request:NextRequest)=>{
 state.calls++;if(state.readOnly)(await import('@/lib/session-cookie-policy')).markSessionCookieReadOnly();
 const response=await handler(Object.assign(request,{auth:state.session}));response.headers.append('set-cookie','__Secure-authjs.session-token=renewed; Path=/; Secure; HttpOnly');return response;
}}));
import {POST} from './route';
beforeEach(()=>{state.calls=0;state.readOnly=false;state.exchange.mockReset().mockResolvedValue(Response.json({access_token:'scoped'}));vi.stubEnv('PORTAL_EXPERIMENT_ORIGIN','https://portal.example');vi.stubEnv('PORTAL_SESSION_MEASUREMENTS_ENABLED','1');});
afterEach(()=>vi.unstubAllEnvs());
const request=(origin='https://portal.example')=>new NextRequest('https://portal.example/api/experiments/session/scoped',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'});
it('default disabled and foreign-origin requests do not authenticate',async()=>{
 vi.stubEnv('PORTAL_SESSION_MEASUREMENTS_ENABLED','0');expect((await POST(request())).status).toBe(404);
 vi.stubEnv('PORTAL_SESSION_MEASUREMENTS_ENABLED','1');expect((await POST(request('https://foreign.example'))).status).toBe(403);expect(state.calls).toBe(0);expect(state.exchange).not.toHaveBeenCalled();
});
it('passes only the authenticated server session and preserves renewal policy',async()=>{
 expect((await POST(request())).headers.getSetCookie()).toHaveLength(1);expect(state.exchange.mock.calls[0][1]).toBe(state.session);
 state.readOnly=true;expect((await POST(request())).headers.getSetCookie()).toEqual([]);
});
