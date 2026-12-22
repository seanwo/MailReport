import {apiServices,primary,complaint,dashboards} from './services.mjs';
import {total} from './queue.mjs';
import {plural} from './feedback.mjs';

export function confirmClear($,count,onConfirm){
  const dialog=$('clearDialog');
  $('clearText').textContent='Remove '+plural(count,'message')+' and any outstanding retries? This will not undo reports already sent.';
  $('keep').onclick=()=>dialog.close();
  $('clearConfirm').onclick=()=>{
    dialog.close();
    onConfirm(count);
  };
  dialog.showModal();
}

export function confirmBatch($,batch){
  const dialog=$('confirm');
  const n=batch.work.length;
  const reasons=[];
  $('confirmText').textContent=plural(n,'message')+' to process.'+
    (batch.retries?' Includes '+plural(batch.retries,'failed report')+' for retry. If delivery was uncertain, check '+dashboards(batch.haus.retry,batch.org.retry)+' first.':'')+
    (batch.counts.submitted?' Skipping '+plural(batch.counts.submitted,'completed message')+'.':'');
  for(const service of apiServices){
    const {slot}=service;
    const counts=batch[slot];
    const active=!!total(counts);
    $(slot+'Line').hidden=!active;
    if(service!==primary)$(slot+'Consent').hidden=!active;
    if(active)reasons.push(service.name+' — '+service.reason);
    $(slot+'New').textContent=String(counts.fresh);
    $(slot+'Retry').textContent=String(counts.retry);
    $(slot+'Total').textContent=String(total(counts));
  }
  const notes=[];
  if(batch.waiting)notes.push(plural(batch.waiting,complaint.name+' report')+' will wait for '+primary.name+' to accept the corresponding message.');
  if(batch.org.retry)notes.push(complaint.name+' retries skip '+primary.name+'.');
  if(batch.paused)notes.push(plural(batch.paused,complaint.name+' report')+' paused until settings are restored.');
  $('dependencies').hidden=!notes.length;
  $('dependencies').textContent=notes.join(' ');
  $('reasons').textContent=reasons.join('\n');
  $('warning').textContent=$('privacy').textContent;
  return new Promise(resolve=>{
    dialog.returnValue='';
    dialog.onclose=()=>resolve(dialog.returnValue==='send');
    $('cancelSend').onclick=()=>dialog.close('cancel');
    $('confirmSend').onclick=()=>dialog.close('send');
    dialog.showModal();
  });
}
