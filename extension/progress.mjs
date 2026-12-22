import {primary} from './services.mjs';
import {plural} from './feedback.mjs';

export function deliveryProgress($){
  function update(processed,count){
    if(processed===undefined){
      $('progressText').textContent='Checking '+primary.name+' categories…';
      return;
    }
    const done=processed===count;
    const percent=done?100:Math.min(99,Math.round(100*processed/count));
    $('progressText').textContent=done?'Processing complete. 100%':
      'Submitting '+(processed+1)+' of '+plural(count,'message')+'… '+percent+'% · Keep this window open.';
    $('progress').max=count;
    $('progress').value=processed;
    $('progress').hidden=false;
  }
  function reset(){
    $('progress').hidden=true;
    $('progressText').textContent='';
  }
  return {update,reset};
}
