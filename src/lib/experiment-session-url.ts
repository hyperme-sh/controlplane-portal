import { publicSetting } from './public-runtime-config';
export function experimentSessionUrl(input:string):string{
  if(publicSetting('NEXT_PUBLIC_PORTAL_SESSION_MEASUREMENTS_ENABLED')!=='1')return input;
  const url=new URL(input);
  if(url.pathname==='/auth/scoped-session'&&!url.search&&!url.hash)return '/api/experiments/session/scoped';
  if(url.pathname==='/auth/network-session'&&!url.search&&!url.hash)return '/api/experiments/session/network';
  throw Error('Unbound session operation');
}
