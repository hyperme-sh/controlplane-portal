import { publicSetting } from './public-runtime-config';
import { nightlySessionUrl } from './nightly-session-url';
/** Marked sessions keep their existing fenced owner path. Default routing is unchanged. */
export function experimentSessionUrl(input:string,marked:unknown):string{
  if(marked!==undefined||publicSetting('NEXT_PUBLIC_PORTAL_SESSION_MEASUREMENTS_ENABLED')!=='1')return nightlySessionUrl(input,marked);
  const url=new URL(input);
  if(url.pathname==='/auth/scoped-session'&&!url.search&&!url.hash)return '/api/experiments/session/scoped';
  if(url.pathname==='/auth/network-session'&&!url.search&&!url.hash)return '/api/experiments/session/network';
  throw Error('Unbound session operation');
}
