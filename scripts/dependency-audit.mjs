export function mayProceed(report) {
  if(report?.auditReportVersion!==2||report.error||!report.vulnerabilities)return false;
  const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  const severities=['info','low','moderate','high','critical'];
  if(!plain(report.vulnerabilities))return false;
  for(const [name,row] of Object.entries(report.vulnerabilities)){
    if(!plain(row)||row.name!==name||!severities.includes(row.severity)
      ||!Array.isArray(row.nodes)||!row.nodes.length||!row.nodes.every(node=>typeof node==='string'&&node)
      ||!Array.isArray(row.via)||!row.via.length
      ||!row.via.every(v=>typeof v==='string'?Boolean(v):plain(v)&&typeof v.name==='string'
        &&Number.isSafeInteger(v.source)&&typeof v.url==='string'&&typeof v.range==='string'&&severities.includes(v.severity)))return false;
  }
  return Object.values(report.vulnerabilities).every(row=>!['high','critical'].includes(row.severity));
}

import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const result=spawnSync('npm',['audit','--json'],{encoding:'utf8',timeout:120000,maxBuffer:32*1024*1024});
  let accepted=false;
  try{
    if(result.error||![0,1].includes(result.status))throw Error();
    const report=JSON.parse(result.stdout);
    accepted=mayProceed(report);
    const high=Object.values(report.vulnerabilities??{}).filter(v=>['high','critical'].includes(v.severity)).length;
    console.log(JSON.stringify({audit:'npm',highOrCriticalPackages:high,
      result:accepted?'passed':'failed'}));
  }catch{console.error('Dependency audit failed or returned an invalid report.');}
  process.exitCode=accepted?0:1;
}
