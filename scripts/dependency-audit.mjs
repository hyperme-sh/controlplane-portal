export function mayProceed(report, lock, until, now=Date.now()) {
  if(report?.auditReportVersion!==2||report.error||!report.vulnerabilities||!lock?.packages)return false;
  const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  const severities=['info','low','moderate','high','critical'];
  if(!plain(report.vulnerabilities)||!plain(lock.packages))return false;
  for(const [name,row] of Object.entries(report.vulnerabilities)){
    if(!plain(row)||row.name!==name||!severities.includes(row.severity)
      ||!Array.isArray(row.nodes)||!row.nodes.length||!row.nodes.every(node=>typeof node==='string'&&node)
      ||!Array.isArray(row.via)||!row.via.length
      ||!row.via.every(v=>typeof v==='string'?Boolean(v):plain(v)&&typeof v.name==='string'
        &&Number.isSafeInteger(v.source)&&typeof v.url==='string'&&typeof v.range==='string'&&severities.includes(v.severity)))return false;
  }
  const expiry=Date.parse(until??'');
  const active=Number.isFinite(expiry)&&now<expiry&&expiry<=Date.parse('2026-11-24T00:00:00Z');
  const vulnerabilities=report.vulnerabilities;
  function excepted(name,seen=new Set()){
    if(!active||seen.has(name))return false;
    const row=vulnerabilities[name];
    if(!row||row.severity!=='high'||!Array.isArray(row.nodes)||!row.nodes.length||!row.nodes.every(node=>lock.packages[node]?.dev===true)||!Array.isArray(row.via)||!row.via.length)return false;
    const path=new Set(seen);path.add(name);
    return row.via.every(v=>typeof v==='string'?excepted(v,path):
      name==='picomatch'&&v.name==='picomatch'&&v.source===1247710&&v.url==='https://github.com/advisories/GHSA-fc5q-39xc-vjpf'&&v.range==='<=4.0.7'&&v.severity==='high');
  }
  return Object.values(vulnerabilities).every(row=>!['high','critical'].includes(row.severity)||excepted(row.name));
}

import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const result=spawnSync('npm',['audit','--json'],{encoding:'utf8',timeout:120000,maxBuffer:32*1024*1024});
  let accepted=false;
  try{
    if(result.error||![0,1].includes(result.status))throw Error();
    const report=JSON.parse(result.stdout),lock=JSON.parse(readFileSync('package-lock.json','utf8'));
    // This explicit argument is the only activation switch; no environment bypass.
    const until=process.argv.length===3&&process.argv[2]==='--allow-dev-picomatch-until-2026-11-24'
      ?'2026-11-24T00:00:00Z':undefined;
    accepted=mayProceed(report,lock,until);
    const high=Object.values(report.vulnerabilities??{}).filter(v=>['high','critical'].includes(v.severity)).length;
    console.log(JSON.stringify({audit:'npm',highOrCriticalPackages:high,
      exception:accepted&&high?'GHSA-fc5q-39xc-vjpf: development-only; expires 2026-11-24T00:00:00Z':null,
      result:accepted?'passed':'failed'}));
  }catch{console.error('Dependency audit failed or returned an invalid report.');}
  process.exitCode=accepted?0:1;
}
