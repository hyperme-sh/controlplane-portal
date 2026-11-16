import {getToken} from 'next-auth/jwt';
import {runtimeNightlyAuthority,requireNightlyClaim} from '@/lib/nightly-run';
export const runtime='nodejs';
export const dynamic='force-dynamic';
/** Verify the encrypted native cookie without rotating provider credentials. */
export async function GET(request:Request){
  try{
    const authority=runtimeNightlyAuthority();if(!authority)return new Response(null,{status:404});
    return authority.request(request,async()=>{
      const secret=process.env.AUTH_SECRET;if(!secret)throw Error('nightly-run-refused');
      const token=await getToken({req:request,secret,secureCookie:true});
      if(!token||typeof token.accountSubject!=='string'||token.authError==='SignInRequired')throw Error('nightly-run-refused');
      const current=typeof token.accessTokenExpiresAt==='number'&&token.accessTokenExpiresAt>Date.now();
      const renewable=typeof token.refreshToken==='string'&&token.refreshToken.length>0;
      if(!current&&!renewable)throw Error('nightly-run-refused');
      // This permits the dashboard shell to mount native session recovery.
      // Protected API requests still require a current access token.
      await requireNightlyClaim(token.nightly_run,token.accountSubject);
      return Response.json({accountSubject:token.accountSubject,nightly_run:token.nightly_run},{headers:{'Cache-Control':'private, no-store'}});
    });
  }catch{return new Response(null,{status:409,headers:{'Cache-Control':'private, no-store'}});}
}
