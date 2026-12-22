import {apiServices,primary,complaint,dashboardLabel} from './services.mjs';
import {submitHaus} from './spamhaus.mjs';
import {submitOrg} from './spamorg.mjs';
import {eligible} from './queue.mjs';
import {readKey} from './keys.mjs';

export const total=counts=>counts.fresh+counts.retry;

export function dashboards(haus,org){
  return [haus&&'the '+dashboardLabel(primary),org&&dashboardLabel(complaint)].filter(Boolean).join(' and ');
}

// Only after confirmation. Keep credentials local and report readiness changes
// without consulting the Settings controls or validating an unsaved draft.
export async function sendBatch(batch,{start,onChange,progress}={}){
  const {apiKey:hausKey}=await readKey(primary.id);
  if(!hausKey)return {blocked:primary,reason:'key'};
  let orgKey;
  if(total(batch.org)){
    orgKey=(await readKey(complaint.id)).apiKey;
    if(!orgKey)return {blocked:complaint,reason:'key'};
    if(!await chrome.permissions.contains(complaint.access))return {blocked:complaint,reason:'access'};
  }
  start?.();

  // Keep independently eligible retries even if a service stops mid-batch.
  let category,work=batch.work,started=0;
  const paused={};
  function pause(service,reason,failedRow){
    // Scope the warning to the failed call and the remaining work it paused.
    const affected=new Set();
    if(failedRow)affected.add(failedRow);
    for(const item of work.slice(started)){
      if(service==='haus'?item.sendHaus:item.sendOrg)affected.add(item.row);
    }
    paused[service]={reason,affected};
    work=work.filter((item,index)=>index<started||eligible(item,paused));
  }
  async function attempt(row,service,send){
    const {reports}=row;
    reports.inFlight=service;
    delete reports.results[service];
    let result;
    try{
      onChange?.(row);
      try{result=await send()}
      catch{result={outcome:'uncertain',label:'Delivery uncertain. Check '+dashboards(service==='haus',service==='org')+' before retrying.'}}
    }finally{reports.inFlight=null}
    const success=result.outcome==='submitted';
    reports[service]=success?'submitted':'failed';
    reports.results[service]=result;
    onChange?.(row);
    if(!success&&result.outcome!=='rejected')pause(service,result.label,row);
  }

  if(total(batch.haus)){
    progress?.();
    const lookup=await primary.check(hausKey);
    category=lookup.category;
    if(!category)pause('haus',lookup.label);
  }
  if(work.length)progress?.(0,work.length);
  while(started<work.length){
    if(started)await new Promise(resolve=>setTimeout(resolve,1000));
    const {row,sendHaus,sendOrg}=work[started++];

    if(sendHaus&&!paused.haus){
      await attempt(row,'haus',()=>submitHaus(hausKey,row.raw,category));
    }
    if(sendOrg&&!paused.org&&row.reports.haus==='submitted'){
      await attempt(row,'org',()=>submitOrg(orgKey,row.raw));
    }
    progress?.(started,work.length);
  }
  const issues=[];
  for(const {slot,name} of apiServices){
    if(!paused[slot])continue;
    const {reason,affected}=paused[slot];
    issues.push({text:name+' · '+reason+(!started?' No email sent.':''),affected});
  }
  return {issues};
}
