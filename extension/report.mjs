import {spamCopTab} from './spamcop.mjs';
import {readKey,saveKey,forgetKey} from './keys.mjs';
import {inspect,readFile,visibleSource,checkApi,submit} from './core.mjs';

const $ = id => document.getElementById(id);
const rows = [];
let busy = true, stop = false, hasKey = false, remembered = false, storageError = false;
let savingTerms = false;
const outstanding = () => rows.filter(r => r.status !== 'submitted');

function notice(message, tone=''){
  $('notice').className = tone;
  $('notice').textContent = message;
}
function refresh(){
  const total = rows.length;
  const n = outstanding().length;
  const failed = rows.filter(r => r.status === 'failed').length;
  $('count').textContent = String(total);
  $('pending').textContent = String(n-failed);
  $('submitted').textContent = String(total-n);
  $('failed').textContent = String(failed);
  $('empty').hidden = !!total;
  $('controls').disabled = busy;
  for(const el of document.querySelectorAll('main button:not(#send,#stop,.scbutton), #keyToggle, #key, #paste, #files, #remember')){
    el.disabled = busy;
  }
  $('ok').disabled = busy || savingTerms;
  $('clear').disabled = busy || !total;
  $('forget').disabled = busy || (!hasKey && !storageError);
  $('check').disabled = busy || !hasKey;
  $('keyText').textContent = hasKey ? (remembered ? 'Key saved' : 'Key in session') : 'Add API key';
  $('reviewTerms').hidden = !n || !hasKey || $('ok').checked || !$('settings').hidden;
  let label = 'Send to Spamhaus';
  if(total && !n) label = 'All reports submitted';
  else if(n && !hasKey) label = 'Add API key in settings';
  else if(n && !$('ok').checked) label = 'Accept terms in settings';
  else if(n) label = 'Send '+n+' report'+(n===1?'':'s')+' to Spamhaus';
  $('send').textContent = busy ? 'Working…' : label;
  $('send').disabled = busy || savingTerms || !n || !hasKey || !$('ok').checked || !$('reason').value.trim();
}

function panel(button,section,open){
  $(section).hidden = !open;
  $(button).setAttribute('aria-expanded',String(open));
}
function settings(open){
  panel('keyToggle','settings',open);
  $('key').value = '';
  $('remember').checked = remembered;
  refresh();
}
$('keyToggle').onclick = () => settings($('settings').hidden);
$('done').onclick = () => {
  settings(false);
  $('keyToggle').focus();
};
$('reviewTerms').onclick = () => {
  settings(true);
  $('ok').focus();
};

// Remember the user's explicit preference only. Sharing a batch still requires confirmation.
const termsId = 'spamhausTermsAccepted';
async function restoreTerms(){
  $('ok').checked = false;
  try{
    const choice = await chrome.storage.local.get(termsId);
    $('ok').checked = choice[termsId] === true;
  }catch{
    $('termsInfo').textContent = 'Could not read this preference. Check the terms again.';
  }
}
$('ok').onchange = async () => {
  savingTerms = true;
  refresh();
  try{
    if($('ok').checked) await chrome.storage.local.set({[termsId]:true});
    else await chrome.storage.local.remove(termsId);
    $('termsInfo').className = '';
    $('termsInfo').textContent = $('ok').checked ? 'Remembered in this browser profile.' : 'Acceptance cleared.';
  }catch{
    $('termsInfo').className = 'error';
    $('termsInfo').textContent = 'Could not save this change. Your choice only applies to this window.';
  }finally{
    savingTerms = false;
    refresh();
  }
};

function add(raw){
  const row = inspect(raw);
  if(rows.some(x => x.raw === raw)) throw Error('Already in this queue.');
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
    row.spamCop.dispose();
    rows.splice(rows.indexOf(row),1);
    card.remove();
    notice('');
    refresh();
  };
  part('small',row.from+' · '+(row.bytes/1000).toFixed(1)+' KB'+(row.attachment?' · Attachment detected':''));
  const badge = part('span','',card,'badge');
  const details = part('details','');
  part('summary','Review full source',details);
  const pre = part('pre','',details);
  details.ontoggle = () => { pre.textContent = details.open ? row.raw : ''; };
  const error = part('small','',card,'errorText');
  row.show = (status,label,detail='') => {
    row.status = status;
    card.className = status;
    badge.textContent = 'Spamhaus · '+label;
    error.textContent = detail;
    error.hidden = !detail;
  };
  row.show('pending','Pending');

  const sc = part('div','',card,'scrow');
  const prepare = part('button','',sc,'scbutton');
  const label = part('span','',prepare);
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 20 20');
  svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d','M11 3h6v6M17 3l-9 9M8 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4');
  svg.append(path);
  prepare.append(svg);
  const status = part('span','',sc,'scstatus');
  status.setAttribute('role','status');
  row.spamCop = spamCopTab(raw, state => {
    label.textContent = state.label;
    prepare.disabled = state.disabled;
    prepare.className = 'scbutton'+(state.label==='View SpamCop'?' open':'');
    status.className = 'scstatus '+state.phase;
    status.textContent = state.message;
  });
  prepare.onclick = row.spamCop.open;
  rows.unshift(row);
  $('list').prepend(card);
  refresh();
}

async function capture(id){
  if(!id) return;
  if(busy){notice('Wait for the current operation to finish, then try again.');return}
  try{
    const [{result}] = await chrome.scripting.executeScript({target:{tabId:id},func:visibleSource});
    if(busy) return;
    if(result?.large) throw Error('This message exceeds 150 KB.');
    if(!result?.raw){
      notice(result?.headersOnly
        ? 'Only headers detected. Import the original .eml file to include the body.'
        : 'Source view not recognized. Select the complete raw message and click the icon again, or use Paste source.');
      return;
    }
    add(result.raw);
    notice('Added to review. Nothing has been sent.','ok');
  }catch(e){if(!busy)notice(e.message || 'Capture failed. Try a .eml file.','error')}
}
chrome.runtime.onMessage.addListener((msg,sender)=>{
  if(sender.id===chrome.runtime.id && Number.isInteger(msg.capture)) void capture(msg.capture);
});

function keyState(present,persistent){
  hasKey = present;
  remembered = persistent;
  storageError = false;
  $('remember').checked = remembered;
  $('key').value = '';
  $('key').placeholder = present ? 'Blank keeps current key' : 'Paste your key here';
  $('lookup').className = '';
  $('lookup').textContent = present ? 'Check email categories without sending mail.' : 'Enter a key to check access.';
}
async function loadKeyState(){
  try{
    const saved = await readKey();
    keyState(!!saved.apiKey,saved.remember);
  }catch{
    keyState(false,false);
    storageError = true;
    $('keyInfo').textContent = 'Could not read key storage. Use Forget key to clear it, then enter your key again.';
  }
}
$('save').onclick = async () => {
  if(busy) return;
  const input = $('key').value.trim(), persistent = $('remember').checked;
  if((!input&&!hasKey)||(input&&!/^[!-~]+$/.test(input))){
    $('keyInfo').textContent = 'Paste only the token, without spaces or Bearer.';
    return;
  }
  busy = true;
  refresh();
  try{
    const apiKey = input || (await readKey()).apiKey;
    await saveKey(apiKey,persistent);
    keyState(true,persistent);
    $('keyInfo').textContent = persistent ? 'Key saved in this browser profile.' : 'Key available for this session only.';
  }catch{
    await loadKeyState();
    $('keyInfo').textContent = 'Could not save this change. Check the key status and try again.';
  }finally{busy=false;refresh()}
};
$('forget').onclick = async () => {
  if(busy)return;
  busy=true;
  refresh();
  try{
    await forgetKey();
    keyState(false,false);
    $('keyInfo').textContent = 'Key removed from this profile.';
    notice('');
  }catch{
    await loadKeyState();
    storageError = true;
    $('keyInfo').textContent = 'Removal incomplete. Try Forget key again.';
  }finally{busy=false;refresh()}
};
async function lookup(key){
  $('lookup').className = '';
  $('lookup').textContent = 'Checking email categories…';
  const result = await checkApi(key);
  $('lookup').className = result.category ? 'ok' : 'error';
  $('lookup').textContent = result.category ? '✓ Connected · Category: '+result.category : result.label;
  return result.category;
}
$('check').onclick = async () => {
  if(busy)return;
  busy=true;
  refresh();
  try{
    const {apiKey} = await readKey();
    await lookup(apiKey);
  }catch{
    $('lookup').className = 'error';
    $('lookup').textContent = 'Could not check the key. No email sent.';
  }finally{busy=false;refresh()}
};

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
  try{
    add($('paste').value);
    $('paste').value='';
    pastePanel(false);
    notice('');
  }catch(e){notice(e.message,'error')}
};
document.onpaste = e => {
  if(busy || e.target?.closest?.('input,textarea,[contenteditable],dialog'))return;
  const text=e.clipboardData?.getData('text/plain');
  if(!text)return;
  e.preventDefault();
  try{add(text);notice('Added to review. Nothing has been sent.','ok')}
  catch(e){notice(e.message,'error')}
};
$('clear').onclick = () => {
  if(busy)return;
  for(const row of rows)row.spamCop.dispose();
  rows.length=0;
  $('list').replaceChildren();
  $('paste').value='';
  notice('');
  refresh();
};
$('choose').onclick = () => $('files').click();
async function load(files){
  if(busy||!files.length)return;
  busy=true;
  refresh();
  const errors=[];
  try{
    for(const f of files){
      try{add(await readFile(f))}catch(e){errors.push(f.name+' — '+e.message)}
    }
    if(!errors.length)panel('fileToggle','filePanel',false);
    notice(errors.join('\n'),'error');
  }finally{busy=false;refresh()}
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
document.ondragover = e => {e.preventDefault();drag(true)};
document.ondragleave = () => drag(false);
document.ondrop = e => {e.preventDefault();drag(false);return load(Array.from(e.dataTransfer.files))};
$('reason').oninput = refresh;
$('stop').onclick = () => {stop=true;$('stop').disabled=true};

function confirmBatch(batch){
  const dialog=$('confirm');
  const retry=batch.filter(r=>r.status==='failed').length;
  $('confirmTitle').textContent='Submit '+batch.length+' report'+(batch.length===1?'':'s')+'?';
  $('confirmText').textContent='Spamhaus will receive the complete messages. This cannot be undone.'+
    (retry?' Includes '+retry+' failed '+(retry===1?'report':'reports')+' for retry. Check the dashboard first if delivery was uncertain.':'');
  return new Promise(resolve=>{
    dialog.returnValue='';
    dialog.onclose=()=>resolve(dialog.returnValue==='send');
    $('cancelSend').onclick=()=>dialog.close('cancel');
    $('confirmSend').onclick=()=>dialog.close('send');
    dialog.showModal();
  });
}

$('send').onclick = async () => {
  if(busy || savingTerms || !$('ok').checked || !hasKey || !$('reason').value.trim())return;
  const batch=outstanding(), reason=$('reason').value;
  if(!batch.length)return;
  busy=true;
  stop=false;
  refresh();
  let active=null, attempted=0;
  try{
    if(!await confirmBatch(batch))return;
    $('stop').hidden=batch.length<2;
    $('stop').disabled=false;
    const {apiKey}=await readKey();
    if(!apiKey){
      keyState(false,false);
      settings(true);
      notice('Please enter your key again.');
      return;
    }
    notice('Checking Spamhaus categories before sending…');
    const category=await lookup(apiKey);
    if(!category){notice($('lookup').textContent+' No email sent.','error');return}
    for(const row of batch){
      if(stop)break;
      active=row;
      notice('Keep this window open. Sending '+(++attempted)+' of '+batch.length+'…');
      row.show('pending','Sending…');
      refresh();
      const result=await submit(apiKey,row.raw,reason,category);
      if(result.done)row.show('submitted',result.label);
      else row.show('failed','Failed',result.label);
      active=null;
      refresh();
      if(result.stop){notice('Stopped. '+result.label,'error');return}
      if(!stop && attempted<batch.length)await new Promise(resolve=>setTimeout(resolve,1000));
    }
    const completed=batch.filter(r=>r.status==='submitted').length;
    if(completed===batch.length)notice('✓ '+completed+' of '+batch.length+' submitted or already reported.','ok');
    else notice((stop?'Stopped. ':'Finished. ')+completed+' of '+batch.length+' submitted or already reported. Check the remaining messages.');
  }catch{
    if(active)active.show('failed','Failed','Delivery uncertain. Check the dashboard before retrying.');
    notice(attempted?'Interrupted. Check your Spamhaus history before retrying.':'Could not prepare submission. No email sent.','error');
  }finally{
    busy=false;
    $('stop').hidden=true;
    refresh();
  }
};
refresh();
await Promise.all([loadKeyState(),restoreTerms()]);
busy=false;
settings(!hasKey);
const tab=Number(location.hash.slice(1));
history.replaceState(null,'',location.pathname);
if(tab)void capture(tab);
