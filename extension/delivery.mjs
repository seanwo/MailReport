import {submit} from './core.mjs';
import {submitOrg} from './spamorg.mjs';
import {eligible} from './queue.mjs';

export const hausReason='I received this unsolicited email and suspect it is spam.';
export const total=counts=>counts.fresh+counts.retry;

export function dashboards(haus,org){
  return [haus&&'the Spamhaus Dashboard',org&&'Spam.org My Complaints'].filter(Boolean).join(' and ');
}

export async function sendBatch(batch,{hausKey,orgKey,check,redraw,progress}){
  // Keep independently eligible retries even if a service stops mid-batch.
  let category,work=batch.work,processed=0;
  const paused={};
  function pause(service,reason){
    paused[service]=reason;
    work=work.filter((item,index)=>index<processed||eligible(item,paused));
  }
  async function attempt(row,service,send){
    row[service+'Label']='Sending…';
    row[service+'Error']='';
    redraw(row);
    let result;
    try{result=await send()}
    catch{result={outcome:'uncertain',label:'Delivery uncertain. Check '+dashboards(service==='haus',service==='org')+' before retrying.'}}
    const success=result.outcome==='submitted';
    row[service]=success?'submitted':'failed';
    row[service+'Label']=success?result.label:'Failed';
    row[service+'Error']=success?'':result.label;
    redraw(row);
    if(!success&&result.outcome!=='rejected')pause(service,result.label);
  }

  if(total(batch.haus)){
    progress(0,work.length);
    const lookup=await check(hausKey);
    category=lookup.category;
    if(!category)pause('haus',lookup.label);
  }
  while(processed<work.length){
    if(processed)await new Promise(resolve=>setTimeout(resolve,1000));
    const {row,sendHaus,sendOrg}=work[processed++];
    progress(processed,work.length);

    if(sendHaus&&!paused.haus){
      await attempt(row,'haus',()=>submit(hausKey,row.raw,hausReason,category));
    }
    if(sendOrg&&!paused.org&&row.haus==='submitted'){
      await attempt(row,'org',()=>submitOrg(orgKey,row.raw));
    }
  }
  const issues=[];
  if(paused.haus)issues.push('Spamhaus · '+paused.haus);
  if(paused.org)issues.push('Spam.org · '+paused.org);
  if(!processed)issues.push('No email sent.');
  return issues;
}
