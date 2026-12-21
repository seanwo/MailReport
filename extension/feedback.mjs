import {queueSummary} from './queue.mjs';

export const plural=(n,word)=>n+' '+word+(n===1?'':'s');

export function feedback($){
  const feedbackDuration=3000;
  let deliveryDetails=null,noticeTimer;
  function notice(message, tone=''){
    $('deliveryWarning').textContent='';
    deliveryDetails=null;
    displayNotice(message,tone);
  }
  function displayNotice(message,tone){
    clearTimeout(noticeTimer);
    $('notice').className = tone;
    $('notice').textContent = message;
  }
  function clearHighlight(row){clearTimeout(row.highlightTimer)}
  function highlight(row,tone){
    clearHighlight(row);
    row.card.setAttribute('data-capture',tone);
    row.highlightTimer=setTimeout(()=>row.card.removeAttribute('data-capture'),feedbackDuration);
  }
  function acquisitionNotice(message,tone){
    // A new input can arrive just as a batch finishes. Keep service warnings visible.
    if(deliveryDetails)$('deliveryWarning').textContent=deliveryDetails.trim();
    deliveryDetails=null;
    displayNotice(message,tone);
    if(tone!=='error')noticeTimer=setTimeout(()=>displayNotice('',''),feedbackDuration);
  }
  function acquisitionError(message){
    acquisitionNotice('✗ '+message,'error');
  }
  function acquisitionResult({added=0,duplicate=0},errors=[]){
    if(added+duplicate+errors.length===1){
      if(errors.length)acquisitionError('Unable to add message. '+errors[0]);
      else if(duplicate)acquisitionNotice('✓ Already added.','duplicate');
      else acquisitionNotice('✓ Message added.','ok');
      return;
    }
    const counts=[];
    if(added)counts.push(added+' added');
    if(duplicate)counts.push(plural(duplicate,'duplicate')+' skipped');
    if(errors.length)counts.push(errors.length+' invalid');
    const summary=counts.join(' · ')+'.';
    if(errors.length)acquisitionError([summary,...new Set(errors)].join('\n'));
    else acquisitionNotice('✓ '+summary,added?'ok':'duplicate');
  }
  function finish(issues){
    deliveryDetails=issues.length?'\n'+issues.join(' '):'';
  }
  function update(batch){
    if(deliveryDetails===null)return;
    const summary=queueSummary(batch);
    displayNotice(summary.text+deliveryDetails,deliveryDetails?'error':summary.tone);
  }
  return {notice,highlight,clearHighlight,acquisitionResult,acquisitionError,finish,update};
}
