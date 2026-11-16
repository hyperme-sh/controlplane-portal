import {pathToFileURL} from 'node:url';
import {deviceTransferScenario} from './device-transfer-scenario.mjs';
import {scheduledDeviceTransfer} from './device-transfer-context.mjs';
const report=(status,cases=[])=>console.log(JSON.stringify({schema_version:1,suite:'portal-device-transfer',status,cases}));
if(!scheduledDeviceTransfer(process.env)){report('blocked');process.exitCode=78;}
else{
 let fixture,driver,status='blocked',cleanup='blocked';
 try{
  const path=process.env.DEVICE_TRANSFER_FIXTURE_DRIVER;if(!path?.startsWith('/'))throw Error('Missing Infra fixture driver');
  driver=await import(pathToFileURL(path).href);fixture=await driver.setup();await driver.readiness(fixture);
  status='failed';await deviceTransferScenario(fixture);status='passed';
 }catch{process.exitCode=1;}
 finally{
  try{if(driver){await driver.teardown(fixture);cleanup='passed';}}catch{cleanup='failed';process.exitCode=1;}
  report(status==='passed'&&cleanup==='passed'?'passed':status==='blocked'?'blocked':'failed',[{name:'two-context-transfer',status},{name:'cleanup',status:cleanup}]);
 }
}
