import {hausReason} from './spamhaus.mjs';
import {sendBatch,dashboards,total} from './delivery.mjs';
import {createCard} from './cards.mjs';
import {feedback,plural} from './feedback.mjs';
import {readKey} from './keys.mjs';
import {inspect,readFile} from './core.mjs';
import {orgAccess,orgReason,orgMinimum} from './spamorg.mjs';
import {findDuplicate,plan,status as messageStatus,submitButton} from './queue.mjs';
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
let busy=true, sending=false, imports=0;
const haus=keyPanel('spamhaus',run);
const org=keyPanel('spamorg',run);
const ui=views($,()=>{haus.resetInput();org.resetInput()},refresh);
const canUseOrg=()=>haus.ready()&&org.ready();
const messages=feedback($);
const {notice,highlight,acquisitionResult}=messages;

async function run(task){
  if(busy)return;
  busy=true;
  refresh();
  try{await task()}finally{
    // Losing access clears only uncommitted choices. Accepted rows keep their retries.
    if(!canUseOrg()){
      for(const row of rows)if(row.haus!=='submitted')row.org=null;
    }
    busy=false;
    refresh();
  }
}
function refresh(changed=rows){
  const orgReady=canUseOrg();
  const context={busy,orgReady,hasKeys:haus.hasKey()&&org.hasKey()};
  for(const row of changed)row.draw(context);
  const batch=plan(rows,orgReady);
  messages.update(batch);
  $('count').textContent=String(rows.length);
  for(const [name,n] of Object.entries(batch.counts))$(name).textContent=String(n);
  $('empty').hidden=!!rows.length;
  $('keyToggle').disabled=busy;
  $('done').disabled=busy&&!$('settings').hidden;
  $('clear').disabled=busy||!!imports||!rows.length;
  haus.update(busy);
  org.update(busy);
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
  messages.clearHighlight(row);
  row.spamCop.dispose();
}

function focusCard(row){
  row.card.focus({preventScroll:true});
  row.card.scrollIntoView({block:'nearest'});
}

function onRemove(row){
  const index=rows.indexOf(row);
  if(busy||index<0)return;
  dispose(row);
  rows.splice(index,1);
  row.card.remove();
  notice('');
  refresh([]);
  const target=rows[index]??rows[index-1];
  if(target)focusCard(target);
  else ($('capture').disabled?$('pasteToggle'):$('capture')).focus();
}
function onChoose(row,checked){
  if(!busy&&canUseOrg()&&row.bytes>=orgMinimum&&row.haus!=='submitted'){
    row.org=checked?'pending':null;
  }
  refresh([row]);
}

function add(raw,input){
  const row = inspect(raw);
  const prior=findDuplicate(rows,raw,input);
  if(prior){
    prior.inputs.add(input);
    if(!$('review').hidden)$('list').scrollTop=prior.card.offsetTop;
    highlight(prior,'duplicate');
    return 'duplicate';
  }
  row.haus='pending';
  row.org=null;
  row.hausLabel='Pending';
  Object.assign(row,createCard(row,{ui,configure,onChoose,onRemove}));
  row.inputs=new Set([input]);
  rows.unshift(row);
  $('list').prepend(row.card);
  if(!$('review').hidden)$('list').scrollTop=0;
  refresh([row]);
  highlight(row,'added');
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
  $('list').replaceChildren();
  $('paste').value='';
  notice('');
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
  const hasOrg=!!total(batch.org);
  $('confirmText').textContent=plural(n,'message')+' to process.'+
    (batch.retries?' Includes '+plural(batch.retries,'failed report')+' for retry. If delivery was uncertain, check '+dashboards(batch.haus.retry,batch.org.retry)+' first.':'')+
    (batch.counts.submitted?' Skipping '+plural(batch.counts.submitted,'completed message')+'.':'');
  for(const name of ['haus','org']){
    const counts=batch[name];
    $(name+'Line').hidden=!total(counts);
    $(name+'New').textContent=String(counts.fresh);
    $(name+'Retry').textContent=String(counts.retry);
    $(name+'Total').textContent=String(total(counts));
  }
  const notes=[];
  if(batch.waiting)notes.push(plural(batch.waiting,'Spam.org report')+' will wait for Spamhaus to accept the corresponding message.');
  if(batch.org.retry)notes.push('Spam.org retries skip Spamhaus.');
  if(batch.paused)notes.push(plural(batch.paused,'Spam.org report')+' paused until settings are restored.');
  $('dependencies').hidden=!notes.length;
  $('dependencies').textContent=notes.join(' ');
  $('orgConsent').hidden=!hasOrg;
  const reasons=[];
  if(total(batch.haus))reasons.push('Spamhaus — '+hausReason);
  if(hasOrg)reasons.push('Spam.org — '+orgReason);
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
    $('progressText').textContent='Checking Spamhaus categories…';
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
  const hausKey=(await readKey()).apiKey;
  if(!hausKey){
    await haus.load();
    notice('Enter your Spamhaus key again. No email sent.','error');
    return;
  }
  let orgKey;
  if(total(batch.org)){
    orgKey=(await readKey('spamorg')).apiKey;
    if(!orgKey||!await chrome.permissions.contains(orgAccess)){
      await org.load();
      notice('Check the Spam.org key in Settings and site access in your browser. No email sent.','error');
      return;
    }
  }
  sending=true;
  notice('');
  refresh([]);

  const issues=await sendBatch(batch,{hausKey,orgKey,check:haus.check,
    redraw:row=>refresh([row]),progress});
  messages.finish(issues);
}

const submitReports=()=>run(async()=>{
  // Freeze the exact destinations before confirmation. Later additions are
  // visible immediately, but cannot join an already reviewed batch.
  const batch=plan(rows,canUseOrg());
  if(imports||!haus.ready()||!batch.work.length)return;
  try{
    if(!await confirmBatch(batch))return;
    await deliver(batch);
  }catch{
    if(sending)messages.finish(['Interrupted. Check '+dashboards(total(batch.haus),total(batch.org))+' before retrying.']);
    else notice('Could not prepare submission. No email sent.','error');
  }finally{
    sending=false;
    $('progress').hidden=true;
    $('progressText').textContent='';
  }
});
refresh();
await Promise.all([haus.init(),org.init()]);
busy=false;
refresh();
if(tab)void captures.capture(tab);
