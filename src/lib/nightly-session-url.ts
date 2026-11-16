/** A marked native session uses the same-origin server to attach its HttpOnly grant. */
export function nightlySessionUrl(input:string, marked:unknown):string {
  if(marked===undefined)return input;
  const url=new URL(input);
  return '/api/internal/nightly-api?path='+encodeURIComponent(url.pathname+url.search);
}
