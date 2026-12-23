import {plural} from './feedback.mjs';

export function deliveryProgress($){
  function prepare(label){
    $('progressText').textContent=label;
  }
  function update(processed,count){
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
  return {prepare,update,reset};
}
