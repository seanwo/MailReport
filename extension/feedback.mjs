import {IncompleteSourceError} from './core.mjs';
import {queueSummary} from './queue.mjs';

export const plural=(n,word)=>n+' '+word+(n===1?'':'s');

// Each timed message owns its close button and cancels its previous timeout.
export function timedDismiss(button,returnFocus){
  let timer;
  return (duration,clear)=>{
    clearTimeout(timer);
    button.hidden=!duration;
    button.onclick=null;
    if(!duration)return;
    function dismiss(){
      const focused=document.activeElement===button;
      clearTimeout(timer);
      button.hidden=true;
      button.onclick=null;
      clear();
      if(focused)returnFocus();
    }
    button.onclick=dismiss;
    timer=setTimeout(dismiss,duration);
  };
}

const feedbackDuration=3000,detailDuration=5000;

export function cardHighlight(card){
  let timer;
  function clear(){
    clearTimeout(timer);
    card.removeAttribute('data-capture');
  }
  function show(tone){
    clearTimeout(timer);
    card.setAttribute('data-capture',tone);
    timer=setTimeout(clear,feedbackDuration);
  }
  return {show,clear};
}

export function feedback($){
  let delivery=null;
  const dismiss=timedDismiss($('dismissNotice'),()=>{
    let target=$('capture').disabled?'pasteToggle':'capture';
    if(!$('pastePanel').hidden)target='paste';
    else if(!$('filePanel').hidden)target='choose';
    $(target).focus({preventScroll:true});
  });
  // The timed banner and the latest delivery result have independent lifetimes.
  function warningText(){
    if(!delivery)return '';
    return delivery.issues.map(issue=>issue.text).join(' ')||delivery.summary;
  }
  function notice(message,tone='',duration){
    if(delivery)delivery.inline=false;
    $('deliveryWarning').textContent=warningText();
    displayNotice(message,tone,duration);
  }
  function reset(){
    delivery=null;
    notice('');
  }
  function removed(row){
    if(delivery){
      for(const issue of delivery.issues)issue.affected.delete(row);
      delivery.issues=delivery.issues.filter(issue=>issue.affected.size);
    }
    // Removing a failed card is not a successful submission. Recompute any
    // remaining failures in the warning area on the next queue refresh.
    if(!delivery?.inline||!delivery.issues.length)notice('');
  }
  $('dismissImport').onclick=()=>{
    displayNotice('','');
    ($('filePanel').hidden?$('fileToggle'):$('choose')).focus();
  };
  function displayNotice(message,tone,duration){
    $('dismissImport').hidden=true;
    const icon=tone==='ok'?'statusCheck':tone==='hint'||tone==='duplicate'?'information':'statusAlert';
    if(message)$('noticeIcon').setAttribute('href','#'+icon);
    else $('noticeIcon').removeAttribute('href');
    $('notice').className = tone;
    $('notice').textContent = message;
    dismiss(duration,()=>displayNotice('',''));
  }
  function acquisitionHint(message){
    notice(message,'hint',feedbackDuration);
  }
  function acquisitionError(message,duration=detailDuration){
    notice(message,'error',duration);
  }
  function acquisitionResult({added=0,duplicate=0},errors=[]){
    if(added+duplicate+errors.length===1){
      if(errors.length)acquisitionError(errors[0].message,errors[0] instanceof IncompleteSourceError?feedbackDuration:detailDuration);
      else if(duplicate)notice('Already added.','duplicate',feedbackDuration);
      else notice('Message added.','ok',feedbackDuration);
      return;
    }
    const counts=[];
    if(added)counts.push(added+' added');
    if(duplicate)counts.push(plural(duplicate,'duplicate')+' skipped');
    if(errors.length)counts.push(errors.length+' invalid');
    const summary=counts.join(' · ')+'.';
    if(errors.length){
      acquisitionError([summary,...new Set(errors.map(e=>e.message))].join('\n'),0);
      $('dismissImport').hidden=false;
    }else notice(summary,added?'ok':'duplicate',feedbackDuration);
  }
  function finish(issues){
    delivery={issues,inline:true,summary:''};
    $('deliveryWarning').textContent='';
  }
  function update(batch){
    if(!delivery)return;
    // A deselected step no longer belongs to the pause, even if selected again later.
    for(const {slot,affected} of delivery.issues){
      if(!slot)continue;
      for(const row of affected){
        if(!row.reports[slot]||row.reports[slot]==='submitted')affected.delete(row);
      }
    }
    delivery.issues=delivery.issues.filter(issue=>issue.affected.size);
    const summary=queueSummary(batch);
    const unresolved=batch.summary.failed||batch.summary.paused;
    delivery.summary=unresolved?summary.text:'';
    if(!delivery.inline){
      $('deliveryWarning').textContent=warningText();
      if(!unresolved&&!delivery.issues.length)delivery=null;
      return;
    }
    if(delivery.issues.length)displayNotice(summary.text+'\n'+warningText(),'error');
    else if(unresolved)displayNotice(summary.text,summary.tone);
    else{
      // A refresh must not restart a successful banner or claim new arrivals were sent.
      delivery=null;
      displayNotice(summary.text,summary.tone,summary.tone==='ok'?detailDuration:0);
    }
  }
  return {notice,reset,removed,acquisitionHint,acquisitionResult,acquisitionError,finish,update};
}
