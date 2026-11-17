// Scheduled isolated browser driver. Credentials are supplied by the CI owner.
// Never run this against shared systems by hand.
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const names=['default-off-no-upload','declined-no-upload','consented-sanitized-crash','withdrawal-stops-upload','stale-consent-refused','account-isolation','session-change-refuses'];
const cases=Object.fromEntries(names.map(name=>[name,'blocked']));
let browser, eventId=null;
try {
  if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_EVENT_NAME!=='schedule'||process.env.NIGHTLY_SUITE!=='portal-browser-crash')throw Error();
  const fixture=JSON.parse(await readFile(process.env.PORTAL_CRASH_BROWSER_FILE,'utf8'));
  if(fixture.version!==1||!Array.isArray(fixture.cookies)||fixture.cookies.length!==2)throw Error();
  for(const origin of [fixture.origin,fixture.disabled_origin]){
    const url=new URL(origin);if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/')throw Error();
  }
  browser=await chromium.launch({headless:true});
  async function page(origin,cookie){
    const context=await browser.newContext({ignoreHTTPSErrors:true});await context.addCookies([cookie]);
    const page=await context.newPage();page.setDefaultTimeout(15000);
    await page.goto(origin+'/dashboard/hypermesh/feedback');
    await page.getByRole('region',{name:'Crash reporting',exact:true}).waitFor();
    return {context,page};
  }
  async function call(page,body){return page.evaluate(async body=>{
    const config=JSON.parse(document.getElementById('portal-public-config').textContent);
    const result=await fetch('/api/diagnostics/browser-crashes',{method:'POST',headers:{'Content-Type':'application/json','X-Tenant-ID':config.NEXT_PUBLIC_LOGIN_TENANT_ID},body:JSON.stringify(body)});
    return {status:result.status,body:await result.json()};
  },body);}
  async function step(name,fn){try{await fn();cases[name]='passed';}catch{cases[name]='failed';}}
  const off=await page(fixture.disabled_origin,fixture.cookies[0]);
  await step('default-off-no-upload',async()=>{
    if((await call(off.page,{action:'read'})).status!==503)throw Error();
    let sent=0;off.page.on('request',request=>{if(request.url().endsWith('/api/diagnostics/browser-crashes')&&request.postDataJSON()?.action==='report')sent++;});
    await off.page.evaluate(()=>window.dispatchEvent(new Event('error')));
    await off.page.waitForTimeout(250);if(sent)throw Error();
  });await off.context.close();
  const first=await page(fixture.origin,fixture.cookies[0]);
  const region=first.page.getByRole('region',{name:'Crash reporting',exact:true});
  let old;
  await step('declined-no-upload',async()=>{
    const read=await call(first.page,{action:'read'});if(read.status!==200||read.body.enabled!==false)throw Error();
    let sent=0;const observe=request=>{if(request.url().endsWith('/api/diagnostics/browser-crashes')&&request.postDataJSON()?.action==='report')sent++;};
    first.page.on('request',observe);await first.page.evaluate(()=>window.dispatchEvent(new Event('error')));await first.page.waitForTimeout(250);
    first.page.off('request',observe);if(sent)throw Error();
  });
  await step('consented-sanitized-crash',async()=>{
    await region.getByRole('button',{name:'Enable crash reports',exact:true}).click();
    await region.getByRole('status').filter({hasText:'Crash reporting is on.'}).waitFor();
    old=(await call(first.page,{action:'read'})).body;
    const response=first.page.waitForResponse(response=>response.url().endsWith('/api/diagnostics/browser-crashes')&&response.request().postDataJSON()?.action==='report');
    await first.page.evaluate(()=>window.dispatchEvent(new ErrorEvent('error',{message:'PROMPT-PRIVATE-MARKER FILE-CONTENTS-MARKER DISK-SERIAL-MARKER',error:new Error('PROMPT-PRIVATE-MARKER FILE-CONTENTS-MARKER DISK-SERIAL-MARKER')})));
    const result=await response;const body=await result.json();if(result.status()!==200||body.state!=='submitted'||!(/^[a-f0-9]{32}$/.test(body.event_id))||/^0+$/.test(body.event_id))throw Error();
    eventId=body.event_id;
  });
  await step('withdrawal-stops-upload',async()=>{
    await region.getByRole('button',{name:'Stop crash reports / retry withdrawal',exact:true}).click();
    await region.getByRole('status').filter({hasText:'Crash reporting stopped.'}).waitFor();
    let sent=0;const observe=request=>{if(request.url().endsWith('/api/diagnostics/browser-crashes')&&request.postDataJSON()?.action==='report')sent++;};
    first.page.on('request',observe);await first.page.evaluate(()=>window.dispatchEvent(new Event('error')));await first.page.waitForTimeout(250);
    first.page.off('request',observe);if(sent)throw Error();
  });
  await step('stale-consent-refused',async()=>{
    if(!old)throw Error();const result=await call(first.page,{action:'report',scope:old.scope,consent_revision:old.revision,kind:'render-error'});
    if(result.status!==401)throw Error();
  });
  const second=await page(fixture.origin,fixture.cookies[1]);
  await step('account-isolation',async()=>{
    const read=await call(second.page,{action:'read'});if(read.status!==200||read.body.enabled!==false||read.body.scope===old?.scope)throw Error();
    const result=await call(second.page,{action:'report',scope:old?.scope,consent_revision:old?.revision,kind:'render-error'});
    if(result.status!==409)throw Error();
  });await second.context.close();
  await step('session-change-refuses',async()=>{
    await first.context.clearCookies();await first.context.addCookies([fixture.cookies[1]]);await first.page.reload();
    await first.page.getByRole('region',{name:'Crash reporting',exact:true}).waitFor();
    const result=await call(first.page,{action:'report',scope:old?.scope,consent_revision:old?.revision,kind:'render-error'});
    if(result.status!==409)throw Error();
  });await first.context.close();
} catch { /* Emit only fixed case classifications, never private fixture data. */ }
finally { await browser?.close(); }
console.log(JSON.stringify({version:1,cases,event_id:eventId}));
if(Object.values(cases).some(value=>value!=='passed'))process.exitCode=1;
