'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useSession} from 'next-auth/react';
import {SenderFlow,ReceiverFlow} from 'sea-device-link-ui';
import 'sea-device-link-ui/styles.css';
import {useTenant} from '@/lib/tenant-context';
import {useTenantSession} from '@/components/tenant-session-context';
import {getEdgeAuthSnapshot} from '@/lib/edge-openapi';
import {createTransferClient,loadTransferSession,type PersonContext} from '@/lib/device-transfer/client';
import type {StoredIdentity} from '@/lib/device-transfer/storage';
export function DeviceTransfer(){
 const {data:session,status}=useSession(),tenant=useTenant(),transport=useTenantSession();
 const context=useRef({subject:session?.accountSubject,tenant:tenant.tenantId,token:transport.accessToken,valid:status==='authenticated'&&!session?.authError&&!transport.switching&&transport.tokenKind==='tenant_session'});
 context.current={subject:session?.accountSubject,tenant:tenant.tenantId,token:transport.accessToken,valid:status==='authenticated'&&!session?.authError&&!transport.switching&&transport.tokenKind==='tenant_session'};
 if(status==='loading')return <p role="status">Checking your sign-in…</p>;
 if(!session)return <Link href="/login?callbackUrl=%2Fdashboard%2Fhypermesh%2Faccount%2Fdevices">Sign in to use an existing identity</Link>;
 if(!context.current.valid||!session.accountSubject||!tenant.tenantId||!transport.accessToken)return <p>Select an authorized scope using the existing scope selector, or reconnect your session. No identity will be created.</p>;
 const subject=session.accountSubject,tenantId=tenant.tenantId,token=transport.accessToken,organization=getEdgeAuthSnapshot().organizationId;
 const current=()=>{const gateway=getEdgeAuthSnapshot();return context.current.valid&&context.current.subject===subject&&context.current.tenant===tenantId&&context.current.token===token&&gateway.organizationId===organization&&gateway.tenantId===tenantId&&gateway.accessToken===token&&gateway.tokenKind==='tenant_session';};
 return <TransferAccount key={JSON.stringify([subject,tenantId,token,organization])} person={{subject,tenant:tenantId,token,current}}/>;
}
function TransferAccount({person}:{person:PersonContext}){
 const [object,setObject]=useState(''),[history,setHistory]=useState('');
 const [fixtureMethod,setFixtureMethod]=useState<'file'|'qr'>('file'),[fixtureText,setFixtureText]=useState('');
 const first=useRef(person),[client,setClient]=useState<ReturnType<typeof createTransferClient>>(),[saved,setSaved]=useState<StoredIdentity|null>(null),[mode,setMode]=useState<'receive'|'send'>('receive'),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const abort=new AbortController();let value:ReturnType<typeof createTransferClient>|undefined;
  const refresh=()=>{void value?.saved().then(row=>{if(!abort.signal.aborted)setSaved(row);}).catch(()=>{if(!abort.signal.aborted)setStatus('Local identity storage is unavailable.');});};
  const attempt = new URLSearchParams(location.search).get('fixtureAttempt');
  const transferPerson = attempt && /^[a-f0-9]{32}$/.test(attempt)
   ? {...first.current,fixtureAttempt:attempt} : first.current;
  void loadTransferSession(transferPerson,abort.signal).then(session=>{if(abort.signal.aborted)return;value=createTransferClient(transferPerson,session,refresh);setClient(value);refresh();}).catch(()=>{if(!abort.signal.aborted)setStatus('Device transfer is unavailable for this account or scope. Check your sign-in and configured services.');});
  return ()=>{abort.abort();value?.dispose();};
 },[]);
 async function work(fn:()=>Promise<string>){setBusy(true);setStatus('');setHistory('');try{setStatus(await fn());}catch{setStatus('Unable to finish. Any identity already saved remains saved. Reconnect your session or retry unlocking.');}finally{setBusy(false);}}
 return <div className="space-y-4"><p>Use your existing SEA identity on another device you control. Missing keys cannot be recreated from your email, wallet or sign-in account.</p>
  {client?<><div className="flex gap-4"><button className="hm-btn" disabled={busy||mode==='receive'} onClick={()=>setMode('receive')}>Receive existing identity</button><button className="hm-btn" disabled={busy||mode==='send'} onClick={()=>setMode('send')}>Send from this device</button></div>
   {mode==='receive'?<ReceiverFlow adapters={client.adapters} help="Use a supported PRF passkey on this device. A different saved identity cannot be overwritten."/>:<><p>Unlock a previously saved identity, or load its complete SociACL keyring JSON. A four-field SEA pair is insufficient.</p><label>Complete local keyring JSON <input type="file" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void work(async()=>{if(file.size>524288)throw Error();const bytes=new Uint8Array(await file.arrayBuffer());try{await client.selectSource(bytes);return 'Existing identity validated for this account.';}finally{bytes.fill(0);}});}}/></label><SenderFlow adapters={client.adapters}/></>}
   {saved&&<section className="hm-panel space-y-3"><h2>Saved identity</h2><p className="break-all">{saved.binding.identity.principal}</p><p>Import is saved. Unlocking validates its binding to your current signed-in account. Your session and memberships stay separate.</p>
    <button className="hm-btn" disabled={busy} onClick={()=>void work(async()=>{if(!await client.resume(saved))throw Error();return 'Saved acknowledgement confirmed. No second import was made.';})}>Retry saved acknowledgement</button>{' '}
    <button className="hm-btn" disabled={busy} onClick={()=>void work(async()=>{await client.activate(saved);return 'Identity unlocked for this signed-in account.';})}>Unlock for this account</button>
   </section>}
   {client.fixture&&mode==='send'&&<form className="hm-panel space-y-3" onSubmit={event=>{
    event.preventDefault();
    void work(async()=>{const published=await client.publishHistory(fixtureMethod,fixtureText);
     setObject(published);setFixtureText('');return 'Encrypted fixture item published.';});
   }}>
    <label>Fixture transfer method <select value={fixtureMethod} disabled={busy}
      onChange={event=>setFixtureMethod(event.target.value==='qr'?'qr':'file')}>
      <option value="file">Pairing file</option><option value="qr">QR</option>
    </select></label>{' '}
    <label>Fixture text <input value={fixtureText} required maxLength={1024} disabled={busy}
      autoComplete="off" onChange={event=>setFixtureText(event.target.value)}/></label>{' '}
    <button type="submit" className="hm-btn" disabled={busy}>Publish encrypted fixture item</button>{' '}
    <button className="hm-btn" type="button" disabled={busy} onClick={()=>void work(async()=>{
     await client.retireHistory(fixtureMethod);return 'Encrypted fixture item retired.';
    })}>Retire encrypted fixture item</button>
    <output data-testid="device-transfer-fixture-object">{client.fixture[fixtureMethod]}</output>
   </form>}
   {client.historyEnabled&&<form className="hm-panel space-y-3" onSubmit={event=>{
    event.preventDefault();
    void work(async()=>{const text=await client.readHistory(object);if(!person.current())throw Error();setHistory(text);return 'Encrypted item opened.';});
   }}>
    <label>Encrypted item ID <input required value={object} disabled={busy} maxLength={169} onChange={event=>{setObject(event.target.value);setHistory('');}}/></label>{' '}
    <button type="submit" className="hm-btn" disabled={busy}>Open encrypted item</button>
    {history&&person.current()&&<output data-testid="device-transfer-history">{history}</output>}
   </form>}
  </>:!status&&<p role="status">Checking device transfer availability…</p>}
  {status&&<p role="status">{status}</p>}
 </div>;
}
