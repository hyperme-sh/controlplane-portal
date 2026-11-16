// @vitest-environment node
import {test,expect} from 'vitest';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPortalMeasurements,measurementScope} from './experiment-measurements';
test('disabled measurement configuration does not read files',async()=>{
 expect(await createPortalMeasurements({PORTAL_MEASUREMENTS_BINDINGS:'invalid'},'tenant',[])).toBeUndefined();
});
test('tenant bindings reject reused principals, rules and still-trusted secrets',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'portal-scope-'));
 try{
  await writeFile(join(dir,'relay'),'a'.repeat(64),{mode:0o600});await writeFile(join(dir,'ingest'),'private-ingestion-key',{mode:0o600});
  const tenant='12345678-1234-4234-8234-123456789abc';
  const b={tenant,clientId:tenant,directory:tenant,endpoint:'https://test.ingest.monitor.azure.com',rule:'dcr-'+'b'.repeat(32),relayOrigin:'https://private.example.test',secretFile:join(dir,'ingest'),relaySecretFile:join(dir,'relay'),sampleEvery:1};
  const env=(rows:unknown[])=>({PORTAL_MEASUREMENTS_ENABLED:'1',PORTAL_MEASUREMENTS_BINDINGS:JSON.stringify(rows)});
  await expect(createPortalMeasurements(env([b]),tenant,['a'.repeat(64)])).rejects.toThrow('Separate');
  await expect(createPortalMeasurements(env([b,{...b,tenant:'22345678-1234-4234-8234-123456789abc'}]),tenant,[])).rejects.toThrow('Separate');
  await expect(createPortalMeasurements(env([b]),'22345678-1234-4234-8234-123456789abc',[])).rejects.toThrow('tenant');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('revoked native scope discards staged rows and concurrent scopes remain separate',async()=>{
 let sent=0;const scope=measurementScope({async read(){return null;},close(){}},()=>{sent++;return true;});
 const row={ActionId:'12345678-1234-4234-8234-123456789abc',Experiment:'workspace-welcome',Variant:'welcome',Metric:'error_rate' as const,ObservedAt:Math.floor(Date.now()/1000),Value:1};
 await Promise.all([false,true].map(accepted=>scope.run({experiment:'workspace-welcome',variant:'welcome',current:()=>true},async()=>{
  scope.stage([row]);await Promise.resolve();scope.accepted(accepted);
 })));
 expect(sent).toBe(1);expect(scope.stage([row])).toBe(false);
});
