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

export function feedback($){
  const feedbackDuration=3000,detailDuration=5000;
  let deliveryDetails=null;
  const dismiss=timedDismiss($('dismissNotice'),()=>{
    let target=$('capture').disabled?'pasteToggle':'capture';
    if(!$('pastePanel').hidden)target='paste';
    else if(!$('filePanel').hidden)target='choose';
    $(target).focus({preventScroll:true});
  });
  function notice(message, tone=''){
    $('deliveryWarning').textContent='';
    deliveryDetails=null;
    displayNotice(message,tone);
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
  function clearHighlight(row){clearTimeout(row.highlightTimer)}
  function highlight(row,tone){
    clearHighlight(row);
    row.card.setAttribute('data-capture',tone);
    row.highlightTimer=setTimeout(()=>row.card.removeAttribute('data-capture'),feedbackDuration);
  }
  function acquisitionNotice(message,tone,duration=feedbackDuration){
    // A new input can arrive just as a batch finishes. Keep service warnings visible.
    if(deliveryDetails)$('deliveryWarning').textContent=deliveryDetails.trim();
    deliveryDetails=null;
    displayNotice(message,tone,duration);
  }
  function acquisitionHint(message){
    acquisitionNotice(message,'hint');
  }
  function acquisitionError(message,duration=detailDuration){
    acquisitionNotice(message,'error',duration);
  }
  function acquisitionResult({added=0,duplicate=0},errors=[]){
    if(added+duplicate+errors.length===1){
      if(errors.length)acquisitionError(errors[0].message,errors[0] instanceof IncompleteSourceError?feedbackDuration:detailDuration);
      else if(duplicate)acquisitionNotice('Already added.','duplicate');
      else acquisitionNotice('Message added.','ok');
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
    }else acquisitionNotice(summary,added?'ok':'duplicate');
  }
  function finish(issues){
    deliveryDetails=issues.length?'\n'+issues.join(' '):'';
  }
  function update(batch){
    if(deliveryDetails===null)return;
    const summary=queueSummary(batch);
    if(!deliveryDetails&&summary.tone==='ok'){
      // Later queue refreshes must not restart the completion banner.
      deliveryDetails=null;
      displayNotice(summary.text,'ok',detailDuration);
    }else displayNotice(summary.text+deliveryDetails,deliveryDetails?'error':summary.tone);
  }
  return {notice,highlight,clearHighlight,acquisitionHint,acquisitionResult,acquisitionError,finish,update};
}
