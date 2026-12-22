import {submitHaus} from './spamhaus.mjs';
import {submitOrg} from './spamorg.mjs';
import {eligible} from './queue.mjs';

export const total=counts=>counts.fresh+counts.retry;

export function dashboards(haus,org){
  return [haus&&'the Spamhaus Dashboard',org&&'Spam.org My Complaints'].filter(Boolean).join(' and ');
}

export async function sendBatch(batch,{hausKey,orgKey,check,redraw,progress}){
  // Keep independently eligible retries even if a service stops mid-batch.
  let category,work=batch.work,started=0;
  const paused={};
  function pause(service,reason){
    paused[service]=reason;
    work=work.filter((item,index)=>index<started||eligible(item,paused));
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
    progress();
    const lookup=await check(hausKey);
    category=lookup.category;
    if(!category)pause('haus',lookup.label);
  }
  if(work.length)progress(0,work.length);
  while(started<work.length){
    if(started)await new Promise(resolve=>setTimeout(resolve,1000));
    const {row,sendHaus,sendOrg}=work[started++];

    if(sendHaus&&!paused.haus){
      await attempt(row,'haus',()=>submitHaus(hausKey,row.raw,category));
    }
    if(sendOrg&&!paused.org&&row.haus==='submitted'){
      await attempt(row,'org',()=>submitOrg(orgKey,row.raw));
    }
    progress(started,work.length);
  }
  const issues=[];
  if(paused.haus)issues.push('Spamhaus · '+paused.haus);
  if(paused.org)issues.push('Spam.org · '+paused.org);
  if(!started)issues.push('No email sent.');
  return issues;
}
