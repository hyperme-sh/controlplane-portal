import { runtimeNightlyAuthority } from '@/lib/nightly-run';
import { NextResponse } from 'next/server';
import { signIn } from "@/auth";

export const dynamic = "force-dynamic";

// A fixed destination prevents redirect injection. Always call the provider:
// normal /login intentionally shortcuts an existing session and cannot step up.
export async function GET(request:Request) {
  const authority=runtimeNightlyAuthority();
  if(authority)return authority.request(request,async()=>{
    const target=await signIn('keycloak',{redirect:false,redirectTo:'/dashboard/hypermesh/host/payouts'},{prompt:'login',max_age:'0',acr_values:'2'});
    if(typeof target!=='string')throw Error('nightly-run-refused');return NextResponse.redirect(target);
  });
  await signIn("keycloak", { redirectTo: "/dashboard/hypermesh/host/payouts" }, {
    prompt: "login", max_age: "0", acr_values: "2",
  });
}
