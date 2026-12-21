import {spamCopTab} from './spamcop.mjs';
import {readKey} from './keys.mjs';
import {inspect,readFile,submit} from './core.mjs';
import {submitOrg,orgAccess,orgReason} from './spamorg.mjs';
import {findDuplicate,plan,status as messageStatus,submitButton,queueSummary,eligible} from './queue.mjs';
import {keyPanel} from './settings.mjs';
import {captureControls} from './capture.mjs';
import {views,symbol} from './views.mjs';

const $ = id => document.getElementById(id);
const {version,author}=chrome.runtime.getManifest();
$('footerVersion').textContent=$('aboutVersion').textContent='v'+version;
$('copyrightName').textContent=author;
$('openAbout').onclick=()=>$('about').showModal();
$('dismissAbout').onclick=$('closeAbout').onclick=()=>$('about').close();
$('about').onclose=()=>$('openAbout').focus();

const rows = [];
let busy=true, sending=false, imports=0;
const haus=keyPanel('spamhaus',run,refresh);
const org=keyPanel('spamorg',run,refresh);
const hausReason='I received this unsolicited email and suspect it is spam.';
const ui=views($,()=>{haus.resetInput();org.resetInput()},refresh);
const canUseOrg=()=>haus.ready()&&org.ready();
const total=counts=>counts.fresh+counts.retry;
const plural=(n,word)=>n+' '+word+(n===1?'':'s');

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
async function run(task){
  if(busy)return;
  busy=true;
  refresh();
  try{await task()}finally{busy=false;refresh()}
}
function refresh(){
  for(const row of rows)row.draw();
  const batch=plan(rows,canUseOrg());
  if(deliveryDetails!==null&&rows.length){
    const summary=queueSummary(rows,canUseOrg());
    displayNotice(summary.text+deliveryDetails,deliveryDetails?'error':summary.tone);
  }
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

function highlight(row,tone){
  clearTimeout(row.highlightTimer);
  row.card.setAttribute('data-capture',tone);
  row.highlightTimer=setTimeout(()=>row.card.removeAttribute('data-capture'),feedbackDuration);
}
function dispose(row){
  clearTimeout(row.highlightTimer);
  row.spamCop.dispose();
}

function add(raw,input){
  const row = inspect(raw);
  const prior=findDuplicate(rows,raw,input);
  if(prior){
    if(!$('review').hidden)$('list').scrollTop=prior.card.offsetTop;
    highlight(prior,'duplicate');
    return 'duplicate';
  }
  const card = document.createElement('article');
  function part(tag,text,parent=card,style=''){
    const el = document.createElement(tag);
    el.className = style;
    el.textContent = text;
    parent.append(el);
    return el;
  }
  const top = part('div','',card,'row space top');
  part('strong',row.subject,top);
  const remove = part('button','Remove',top);
  remove.onclick = () => {
    if(busy || !rows.includes(row)) return;
    dispose(row);
    rows.splice(rows.indexOf(row),1);
    card.remove();
    notice('');
    refresh();
  };
  part('small',row.from+' · '+(row.bytes/1000).toFixed(1)+' KB'+(row.attachment?' · Possible attachment':''));
  const sourceLine=part('div','',card,'sourceLine');
  const destination=part('div','',sourceLine,'destination');
  const badge=part('span','',destination,'badge');
  ui.info(destination,'haus','About Spamhaus');
  const details=part('details','',sourceLine);
  const summary=part('summary','Review full source',details);
  summary.prepend(symbol('chevron'));
  const pre = part('pre','',details);
  details.ontoggle = () => { pre.textContent = details.open ? row.raw : ''; };
  const error = part('small','',card,'errorText');
  const line=part('div','',card,'orgrow');
  const option=part('div','',line,'option');
  const choice=part('label','',option,'choice');
  const select=part('input','',choice);
  select.type='checkbox';
  part('span','Also submit to Spam.org',choice);
  const outcome=part('span','',option);
  outcome.setAttribute('role','status');
  ui.info(option,'org','Why use Spam.org?');
  const hint=part('span','',line,'orghint');
  const config=part('button','Configure API key',line,'link');
  config.onclick=configure;
  const orgError=part('small','',card,'errorText');
  row.haus='pending';
  row.org=null;
  row.hausLabel='Pending';
  const tooSmall=row.bytes<100;
  select.onchange=()=>{
    if(!busy&&canUseOrg()&&!tooSmall&&row.haus!=='submitted'){
      row.org=select.checked?'pending':null;
    }
    refresh();
  };
  row.draw=()=>{
    remove.disabled=busy;
    card.className=row.haus;
    badge.textContent='Spamhaus · '+row.hausLabel;
    error.textContent=row.hausError||'';
    error.hidden=!row.hausError;
    const locked=row.haus==='submitted';
    const enabled=canUseOrg()&&!tooSmall;
    // Clear uncommitted selections on loss of consent or key. Retain the
    // second step for an already accepted message, but pause its delivery.
    if(!enabled&&!locked&&!sending)row.org=null;
    choice.hidden=locked;
    select.disabled=busy||locked||!enabled;
    select.checked=!!row.org;
    outcome.hidden=!locked;
    if(locked){
      const paused=row.org&&row.org!=='submitted'&&!enabled;
      const label=!row.org?'Not selected':paused?'Paused':row.orgLabel||'Pending';
      outcome.className='badge '+(paused||!row.org?'waiting':row.org);
      outcome.textContent='Spam.org · '+label;
    }
    config.hidden=locked||tooSmall||enabled;
    config.disabled=busy;
    config.textContent=haus.hasKey()&&org.hasKey()?'Review Settings':'Configure API key';
    hint.hidden=locked||!config.hidden;
    hint.className='orghint';
    hint.textContent=tooSmall?'Minimum 100 bytes':'Optional';
    if(!locked&&row.org){
      const waiting=row.haus==='failed'||row.hausLabel==='Sending…';
      hint.className=waiting?'badge waiting':'badge pending';
      hint.textContent=waiting?'Waiting for Spamhaus':'Spam.org · Pending';
    }
    orgError.textContent=row.orgError||'';
    orgError.hidden=!row.orgError||!enabled;
  };

  const sc = part('div','',card,'scrow');
  const action=part('div','',sc,'option');
  const prepare = part('button','',action,'scbutton');
  const label = part('span','',prepare);
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 20 20');
  svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d','M11 3h6v6M17 3l-9 9M8 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4');
  svg.append(path);
  prepare.append(svg);
  ui.info(action,'cop','Why use SpamCop?');
  const status = part('span','',sc,'scstatus');
  status.setAttribute('role','status');
  row.spamCop = spamCopTab(raw, state => {
    label.textContent = state.label;
    prepare.disabled = state.disabled;
    prepare.className = 'scbutton'+(state.hasTab&&!state.retry?' open':'');
    status.className = 'scstatus '+state.phase;
    status.textContent = state.message;
  });
  prepare.onclick = row.spamCop.open;
  row.input=input;
  row.card=card;
  rows.unshift(row);
  $('list').prepend(card);
  if(!$('review').hidden)$('list').scrollTop=0;
  refresh();
  highlight(row,'added');
  return 'added';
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
function acquire(raw,input='paste'){
  try{
    const result=add(raw,input);
    acquisitionResult({[result]:1});
    return true;
  }catch(e){
    acquisitionError('Unable to add message. '+e.message);
    return false;
  }
}
const captures=captureControls($,raw=>acquire(raw,'capture'),acquisitionError);

function pastePanel(open){
  panel('pasteToggle','pastePanel',open);
  if(open){
    panel('fileToggle','filePanel',false);
    $('paste').focus();
  }
}
$('pasteToggle').onclick = () => pastePanel($('pastePanel').hidden);
$('fileToggle').onclick = () => {
  pastePanel(false);
  panel('fileToggle','filePanel',$('filePanel').hidden);
};
$('cancelPaste').onclick = () => {
  $('paste').value='';
  pastePanel(false);
};
$('add').onclick = () => {
  if(acquire($('paste').value)){
    $('paste').value='';
    pastePanel(false);
  }
};
document.onpaste = e => {
  if($('review').hidden||e.target?.closest?.('input,textarea,[contenteditable],dialog'))return;
  const text=e.clipboardData?.getData('text/plain');
  if(!text)return;
  e.preventDefault();
  acquire(text);
};
for(const state of ['pending','submitted','failed']){
  $('jump'+state).onclick=()=>{
    const row=rows.find(item=>messageStatus(item)===state);
    row?.card.scrollIntoView({block:'nearest'});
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
  refresh();
  const counts={added:0,duplicate:0},errors=[];
  try{
    for(const f of files){
      try{counts[add(await readFile(f),'file')]++}
      catch(e){errors.push(e.message)}
    }
    if(!errors.length)panel('fileToggle','filePanel',false);
    acquisitionResult(counts,errors);
  }finally{imports--;refresh()}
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

function dashboards(haus,org){
  return [haus&&'the Spamhaus Dashboard',org&&'Spam.org My Complaints'].filter(Boolean).join(' and ');
}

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

async function attempt(row,service,send){
  row[service+'Label']='Sending…';
  row[service+'Error']='';
  refresh();
  let result;
  try{result=await send()}
  catch{result={stop:true,label:'Delivery uncertain. Check '+dashboards(service==='haus',service==='org')+' before retrying.'}}
  row[service]=result.done?'submitted':'failed';
  row[service+'Label']=result.done?result.label:'Failed';
  row[service+'Error']=result.done?'':result.label;
  refresh();
  return result;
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
  refresh();

  // Keep independently eligible retries even if a service stops mid-batch.
  let category,work=batch.work,processed=0;
  const paused={};
  function pause(service,reason){
    paused[service]=reason;
    work=work.filter((item,index)=>index<processed||eligible(item,paused));
  }
  if(total(batch.haus)){
    $('progressText').textContent='Checking Spamhaus categories…';
    const lookup=await haus.check(hausKey);
    category=lookup.category;
    if(!category)pause('haus',lookup.label);
  }
  while(processed<work.length){
    if(processed)await new Promise(resolve=>setTimeout(resolve,1000));
    const {row,sendHaus,sendOrg}=work[processed++];
    const percent=Math.round(100*processed/work.length);
    $('progressText').textContent='Submitting '+processed+' of '+plural(work.length,'message')+'… '+percent+'% · Keep this window open.';
    $('progress').max=work.length;
    $('progress').value=processed;
    $('progress').hidden=false;

    if(sendHaus&&!paused.haus){
      const result=await attempt(row,'haus',()=>submit(hausKey,row.raw,hausReason,category));
      if(result.stop&&!result.messageOnly)pause('haus',result.label);
    }
    if(sendOrg&&!paused.org&&row.haus==='submitted'){
      const result=await attempt(row,'org',()=>submitOrg(orgKey,row.raw));
      if(result.stop)pause('org',result.label);
    }
  }
  const issues=[];
  if(paused.haus)issues.push('Spamhaus · '+paused.haus);
  if(paused.org)issues.push('Spam.org · '+paused.org);
  if(!processed)issues.push('No email sent.');
  deliveryDetails=issues.length?'\n'+issues.join(' '):'';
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
    notice(sending?'Interrupted. Check '+dashboards(total(batch.haus),total(batch.org))+' before retrying.':'Could not prepare submission. No email sent.','error');
  }finally{
    sending=false;
    $('progress').hidden=true;
    $('progressText').textContent='';
  }
});
refresh();
await Promise.all([haus.init(),org.init()]);
busy=false;
if(!haus.hasKey())ui.settings();
else refresh();
const tab=Number(location.hash.slice(1));
history.replaceState(null,'',location.pathname);
if(tab)void captures.capture(tab);
