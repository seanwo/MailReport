import {apiServices,optionalServices,primary,complaint} from './services.mjs';
import {renderServices} from './service-ui.mjs';
import {sendBatch,dashboards,total} from './delivery.mjs';
import {createCard} from './cards.mjs';
import {feedback,plural} from './feedback.mjs';
import {readFile} from './core.mjs';
import {createRow,findDuplicate,plan,status as messageStatus,submitButton} from './queue.mjs';
import {keyPanel} from './settings.mjs';
import {captureControls} from './capture.mjs';
import {views} from './views.mjs';

const $ = id => document.getElementById(id);
// Install no capture, paste, drop, or settings handlers until the user agrees.
async function requireConsent(){
  const key='privacyNoticeV1';
  const saved=await chrome.storage.local.get(key).catch(()=>({}));
  if(saved[key]===true)return;
  const dialog=$('firstUse'),agree=$('agreePrivacy');
  await new Promise(resolve=>{
    dialog.onclose=()=>window.close();
    $('declinePrivacy').onclick=()=>dialog.close();
    agree.onclick=async()=>{
      agree.disabled=true;
      $('declinePrivacy').disabled=true;
      dialog.oncancel=e=>e.preventDefault();
      try{
        await chrome.storage.local.set({[key]:true});
      }catch{
        $('privacyError').hidden=false;
        agree.disabled=false;
        $('declinePrivacy').disabled=false;
        dialog.oncancel=null;
        agree.focus();
        return;
      }
      dialog.onclose=null;
      dialog.close();
      resolve();
    };
    dialog.showModal();
  });
  $('capture').focus();
}
const tab=Number(location.hash.slice(1));
history.replaceState(null,'',location.pathname);
await requireConsent();

const {version,author}=chrome.runtime.getManifest();
$('footerVersion').textContent=$('aboutVersion').textContent='v'+version;
$('copyrightName').textContent=author;
$('openAbout').onclick=()=>$('about').showModal();
$('dismissAbout').onclick=$('closeAbout').onclick=()=>$('about').close();
$('about').onclose=()=>$('openAbout').focus();

const rows = [];
const cards=new WeakMap();
let busy=true, sending=false, imports=0;
const fields=renderServices($);
const controls={};
for(const service of apiServices)controls[service.slot]=keyPanel(service,fields[service.slot],run);
const panels=Object.values(controls);
const {haus,org}=controls;
const ui=views($,()=>panels.forEach(panel=>panel.resetInput()),refresh);
$('reviewTerms').textContent='Review '+complaint.name+' Settings to resume paused reports';
const available=({slot,requires})=>controls[requires.slot].ready()&&controls[slot].ready();
const messages=feedback($);
const {notice,acquisitionResult}=messages;

async function run(task){
  if(busy)return;
  busy=true;
  refresh();
  try{await task()}finally{
    // Losing access clears only uncommitted choices. Accepted rows keep their retries.
    if(!available(complaint)){
      for(const row of rows)if(row.reports.haus!=='submitted')row.reports.org=null;
    }
    busy=false;
    refresh();
  }
}
function refresh(changed=rows){
  const availability={};
  for(const service of optionalServices){
    const hasKeys=controls[service.requires.slot].hasKey()&&controls[service.slot].hasKey();
    availability[service.slot]={ready:available(service),hasKeys};
  }
  for(const row of changed)cards.get(row).draw({busy,availability});
  const batch=plan(rows,availability.org.ready);
  messages.update(batch);
  $('count').textContent=String(rows.length);
  for(const [name,n] of Object.entries(batch.counts))$(name).textContent=String(n);
  $('empty').hidden=!!rows.length;
  $('keyToggle').disabled=busy;
  $('done').disabled=busy&&!$('settings').hidden;
  $('clear').disabled=busy||!!imports||!rows.length;
  for(const panel of panels)panel.update(busy);
  const button=submitButton(batch,haus.ready(),sending);
  $('reviewTerms').hidden=busy||!$('settings').hidden||!batch.paused||!!button.settings;
  $('send').textContent=button.label;
  $('send').disabled=busy||!!imports||button.disabled;
  $('send').onclick=button.settings?configure:submitReports;
}

function panel(button,section,open){
  $(section).hidden = !open;
  $(button).setAttribute('aria-expanded',String(open));
}
function configure(){
  if(busy)return;
  if($('settings').hidden)ui.settings();
  (haus.ready()?org:haus).focus();
}
$('reviewTerms').onclick=configure;

function dispose(row){
  cards.get(row).dispose();
  cards.delete(row);
}

function focusCard(row){
  const {card}=cards.get(row);
  card.focus({preventScroll:true});
  card.scrollIntoView({block:'nearest'});
}

function onRemove(row){
  const index=rows.indexOf(row);
  if(busy||index<0)return;
  dispose(row);
  rows.splice(index,1);
  messages.removed(row);
  refresh([]);
  const target=rows[index]??rows[index-1];
  if(target)focusCard(target);
  else ($('capture').disabled?$('pasteToggle'):$('capture')).focus();
}
function onChoose(row,slot,checked){
  if(slot===complaint.slot&&!busy&&available(complaint)&&row.bytes>=complaint.minimum&&row.reports.haus!=='submitted'){
    row.reports.org=checked?'pending':null;
  }
  refresh([row]);
}

function add(raw,input){
  const row=createRow(raw,input);
  const prior=findDuplicate(rows,raw,input);
  if(prior){
    prior.inputs.add(input);
    const view=cards.get(prior);
    if(!$('review').hidden)$('list').scrollTop=view.card.offsetTop;
    view.highlight('duplicate');
    return 'duplicate';
  }
  const view=createCard(row,{ui,configure,onChoose,onRemove});
  cards.set(row,view);
  rows.unshift(row);
  $('list').prepend(view.card);
  if(!$('review').hidden)$('list').scrollTop=0;
  refresh([row]);
  view.highlight('added');
  return 'added';
}

function acquire(raw,input='paste'){
  try{
    const result=add(raw,input);
    acquisitionResult({[result]:1});
    return true;
  }catch(e){
    acquisitionResult({},[e]);
    return false;
  }
}
const captures=captureControls($,raw=>acquire(raw,'capture'),messages);

function pastePanel(open){
  panel('pasteToggle','pastePanel',open);
  if(open){
    panel('fileToggle','filePanel',false);
    $('paste').focus();
  }
}
$('pasteToggle').onclick = () => $('pastePanel').hidden?pastePanel(true):closePaste();
$('fileToggle').onclick = () => {
  pastePanel(false);
  panel('fileToggle','filePanel',$('filePanel').hidden);
};
function closePaste(){
  $('paste').value='';
  pastePanel(false);
  $('pasteToggle').focus();
}
document.onpaste = e => {
  const inPanel=e.target===$('paste');
  if($('review').hidden||(!inPanel&&e.target?.closest?.('input,textarea,[contenteditable],dialog')))return;
  const text=e.clipboardData?.getData('text/plain');
  if(!text)return;
  e.preventDefault();
  const accepted=acquire(text);
  if(!inPanel)return;
  if(accepted)closePaste();
  else{
    $('paste').value='';
    $('paste').focus();
  }
};
for(const state of ['pending','submitted','failed']){
  $('jump'+state).onclick=()=>{
    const row=rows.find(item=>messageStatus(item)===state);
    if(row)focusCard(row);
  };
}
let clearCount=0;
$('clear').onclick = () => {
  if(busy||imports||!rows.length)return;
  clearCount=rows.length;
  $('clearText').textContent='Remove '+plural(rows.length,'message')+' and any outstanding retries? This will not undo reports already sent.';
  $('clearDialog').showModal();
};
$('keep').onclick=()=>$('clearDialog').close();
$('clearConfirm').onclick=()=>{
  $('clearDialog').close();
  if(busy||imports)return;
  if(clearCount!==rows.length){notice('Queue changed. Review the new messages before clearing.');return}
  for(const row of rows)dispose(row);
  rows.length=0;
  $('paste').value='';
  messages.reset();
  refresh();
};
$('choose').onclick = () => $('files').click();
async function load(files){
  if(!files.length)return;
  imports++;
  refresh([]);
  const counts={added:0,duplicate:0},errors=[];
  try{
    for(const f of files){
      try{counts[add(await readFile(f),'file')]++}
      catch(e){errors.push(e)}
    }
    if(!errors.length)panel('fileToggle','filePanel',false);
    acquisitionResult(counts,errors);
  }finally{imports--;refresh([])}
}
$('files').onchange = () => {
  const files=Array.from($('files').files);
  $('files').value='';
  return load(files);
};
function drag(over){
  $('drop').classList.toggle('over',over);
  $('fileToggle').classList.toggle('over',over);
}
document.ondragover = e => {e.preventDefault();drag(!$('review').hidden)};
document.ondragleave = () => drag(false);
document.ondrop = e => {e.preventDefault();drag(false);if(!$('review').hidden)return load(Array.from(e.dataTransfer.files))};

function confirmBatch(batch){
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

function progress(processed,count){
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

async function deliver(batch){
  const {blocked,reason,issues}=await sendBatch(batch,{
    start(){
      sending=true;
      messages.reset();
      refresh([]);
    },
    onChange:row=>refresh([row]),progress
  });
  if(blocked){
    controls[blocked.slot].invalidate(reason);
    notice(blocked===primary?'Enter your '+blocked.name+' key again. No email sent.':
      'Check the '+blocked.name+' key in Settings and site access in your browser. No email sent.','error');
    return;
  }
  messages.finish(issues);
}

const submitReports=()=>run(async()=>{
  // Freeze the exact destinations before confirmation. Later additions are
  // visible immediately, but cannot join an already reviewed batch.
  const batch=plan(rows,available(complaint));
  if(imports||!haus.ready()||!batch.work.length)return;
  try{
    if(!await confirmBatch(batch))return;
    await deliver(batch);
  }catch{
    if(sending){
      const affected=new Set(batch.work.map(item=>item.row).filter(row=>messageStatus(row)!=='submitted'));
      const text='Interrupted. Check '+dashboards(total(batch.haus),total(batch.org))+' before retrying.';
      messages.finish([{text,affected}]);
    }else notice('Could not prepare submission. No email sent.','error');
  }finally{
    sending=false;
    $('progress').hidden=true;
    $('progressText').textContent='';
  }
});
refresh();
await Promise.all(panels.map(panel=>panel.init()));
busy=false;
refresh();
if(tab)void captures.capture(tab);
