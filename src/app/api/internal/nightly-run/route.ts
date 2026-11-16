import { runtimeNightlyAuthority } from '@/lib/nightly-run';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request){
  try {
    const authority=runtimeNightlyAuthority();
    if(authority)return authority.control(request);
  }catch{/* Unknown or absent authority never supplies terminal proof. */}
  return new Response(JSON.stringify({error:'nightly-run-refused'}),{status:409,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
}
