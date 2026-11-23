import assert from 'node:assert/strict';
/** Infra owns executable setup/readiness/teardown and real login/PRF drivers.
 * No storageState, injected token, fabricated identity or fallback fixture. */
export async function deviceTransferScenario({source,receiver,origin,authenticate,unlockSource,completePrf,scanQr,assertIdentityAndAccess,historyFixture},{method='file',cancelFirst=true,checkpoint=async()=>{}}={}){
 assert.ok(['file','qr'].includes(method));
 if(historyFixture)for(const action of ['publish','verify','retire'])assert.equal(typeof historyFixture[action],'function');
 for(const page of [source,receiver]){await page.goto(origin+'/dashboard/hypermesh/account/devices');await authenticate(page);}
 await source.getByRole('button',{name:'Send from this device',exact:true}).click();await unlockSource(source);
 async function invite(){
  await receiver.getByRole('button',{name:'Create pairing request',exact:true}).click();await completePrf(receiver);
  await receiver.getByRole('img',{name:'Pairing QR for the source device'}).waitFor();
 }
 async function scan(){
  await source.getByRole('button',{name:'Scan receiving device QR',exact:true}).click();await scanQr({source,receiver});
  await source.getByRole('button',{name:'Confirm destination and unlock identity',exact:true}).waitFor();
 }
 let download,fixtureObject,publicationStarted=false;
 try{
  if(historyFixture){
   publicationStarted=true;fixtureObject=await historyFixture.publish({source,method});
   await historyFixture.verify({page:source,object:fixtureObject});
  }
  await invite();
  if(cancelFirst){
   await scan();
   await source.getByRole('button',{name:'Cancel pairing',exact:true}).click();await receiver.getByRole('button',{name:'Cancel pairing',exact:true}).click();
   await assertIdentityAndAccess({source,receiver,imported:false});
   for(const page of [source,receiver])await page.getByRole('button',{name:'Start a new pairing request',exact:true}).click();
   await invite();
  }
  await checkpoint('invited',{source,receiver});
  if(method==='qr')await scan();
  else{
   const downloading=receiver.waitForEvent('download');await receiver.getByRole('button',{name:'Save pairing file',exact:true}).click();download=await downloading;
   await source.getByLabel('Or open the receiving device’s pairing file').setInputFiles(await download.path());
  }
  await source.getByRole('button',{name:'Confirm destination and unlock identity',exact:true}).click();await completePrf(source);
  await receiver.getByRole('button',{name:'Check source admission and offer',exact:true}).click();
  await source.getByRole('button',{name:'Connect after receiver activation',exact:true}).click();
  await receiver.getByRole('button',{name:'Check source admission and offer',exact:true}).click();
  const comparison=await source.locator('.sea-device-link > fieldset > p > code').textContent(),other=await receiver.locator('.sea-device-link > fieldset > p > code').textContent();assert.equal(comparison,other);assert.match(comparison,/^[a-f0-9]{8}(-[a-f0-9]{8}){7}$/);
  for(const page of [source,receiver]){await page.getByLabel('Full comparison from the other device').fill(comparison);await page.getByRole('button',{name:'Confirm identity, destination and comparison',exact:true}).click();}
  await checkpoint('confirmed',{source,receiver});
  await source.getByRole('button',{name:'Send encrypted identity',exact:true}).click();
  await checkpoint('sent',{source,receiver});
  // Lose only acknowledgement, after the atomic import has completed.
  await receiver.route('**/api/identity/device-transfer',route=>route.request().postDataJSON()?.body?.action==='complete'?route.abort():route.continue());
  await receiver.getByRole('button',{name:'Import using local protection',exact:true}).click();await receiver.getByRole('heading',{name:'Saved identity',exact:true}).waitFor();
  await receiver.unroute('**/api/identity/device-transfer');await receiver.reload();
  await receiver.getByRole('button',{name:'Retry saved acknowledgement',exact:true}).click();await completePrf(receiver);
  await receiver.getByText('Saved acknowledgement confirmed. No second import was made.',{exact:true}).waitFor();
  await source.getByRole('button',{name:'Check durable acknowledgement',exact:true}).click();
  await receiver.getByRole('button',{name:'Unlock for this account',exact:true}).click();await completePrf(receiver);
  if(historyFixture)await historyFixture.verify({page:receiver,object:fixtureObject});
  await assertIdentityAndAccess({source,receiver,imported:true,historyVerified:!!historyFixture});
 }finally{
  try{await download?.delete();}finally{if(publicationStarted)await historyFixture.retire({source,method});}
 }
}
