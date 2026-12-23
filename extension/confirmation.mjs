import {apiServices,dashboards} from './services.mjs';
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
  const messageCount=batch.work.length;
  const reasons=[],notes=[];
  const retries=batch.destinations.filter(({slot})=>batch.calls[slot].retry);
  $('confirmText').textContent=plural(messageCount,'message')+' to process.'+
    (batch.retries?' Includes '+plural(batch.retries,'failed report')+' for retry. If delivery was uncertain, check '+dashboards(retries)+' first.':'')+
    (batch.counts.submitted?' Skipping '+plural(batch.counts.submitted,'completed message')+'.':'');
  for(const service of apiServices){
    const {slot,name,requires}=service;
    const counts=batch.calls[slot];
    const active=!!total(counts);
    $(slot+'Line').hidden=!active;
    if(requires)$(slot+'Consent').hidden=!active;
    if(active)reasons.push(service.name+' — '+service.reason);
    $(slot+'New').textContent=String(counts.fresh);
    $(slot+'Retry').textContent=String(counts.retry);
    $(slot+'Total').textContent=String(total(counts));
    if(counts.waiting)notes.push(plural(counts.waiting,name+' report')+' will wait for '+requires.name+' to accept the corresponding message.');
    if(requires&&counts.retry)notes.push(name+' retries skip '+requires.name+'.');
    if(counts.paused)notes.push(plural(counts.paused,name+' report')+' paused until settings are restored.');
  }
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
