import {inspect,readFile,visibleSource,submit} from './core.mjs';
const $=id=>document.getElementById(id);
const rows=[];
let busy=false, stop=false, hasKey=false;
function notice(msg){$('notice').textContent=msg}
function pending(){return rows.filter(r=>!r.done)}
function refresh(){
 const n=pending().length;
 $('count').textContent='Review queue · '+rows.length;
 $('empty').hidden=!!rows.length;
 $('clear').disabled=busy||!rows.length;
 $('controls').disabled=busy;
 for(const el of document.querySelectorAll('button:not(#send,#stop),#key,#paste,#files'))el.disabled=busy;
 $('forget').disabled=busy||!hasKey;
 $('keyToggle').textContent=hasKey?'Key in session':'Add API key';
 $('send').textContent=busy?'Working…':n?'Send '+n+' report'+(n===1?'':'s')+' to Spamhaus':'Send to Spamhaus';
 $('send').disabled=busy||!n||!hasKey||!$('ok').checked||!$('reason').value.trim();
}
function changed(){$('ok').checked=false;refresh()}
function add(raw){
 const row=inspect(raw);
 if(rows.some(x=>x.raw===raw))throw Error('Already in this queue.');
 rows.push(row);
 const card=document.createElement('article');
 function part(tag,text,parent=card){
  const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
 }
 const remove=part('button','Remove');
 remove.onclick=()=>{if(!busy){rows.splice(rows.indexOf(row),1);card.remove();changed()}};
 part('strong',row.subject);
 part('small',row.from);
 part('small',(row.bytes/1000).toFixed(1)+' KB'+(row.attachment?' · Attachment detected':''));
 const d=part('details','');part('summary','Review full source',d);
 const pre=part('pre','',d);d.ontoggle=()=>{pre.textContent=d.open?row.raw:''};
 const state=part('b','Pending');
 row.show=text=>{state.textContent=text;card.classList.toggle('done',!!row.done)};
 $('list').append(card);changed();
}
async function capture(id){
 if(!id||busy)return;
 try{
  const [{result}]=await chrome.scripting.executeScript({target:{tabId:id},func:visibleSource});
  if(busy)return;
  if(result?.large)throw Error('This message exceeds 150 KB.');
  if(!result?.raw){$('help').open=true;notice('No full message source detected. Use the instructions above.');return}
  add(result.raw);notice('');
 }catch(e){if(!busy)notice(e.message||'Capture failed. Try a .eml file.')}
}
chrome.runtime.onMessage.addListener((msg,sender)=>{
 if(sender.id===chrome.runtime.id&&Number.isInteger(msg.capture))void capture(msg.capture);
});
$('keyToggle').onclick=()=>{$('settings').hidden=!$('settings').hidden;$('key').value='';if(!$('settings').hidden)$('key').focus()};
$('save').onclick=async()=>{
 const key=$('key').value.trim();
 if(!/^[!-~]+$/.test(key)){$('keyInfo').textContent='Paste only the token, without spaces or Bearer.';return}
 try{
  await chrome.storage.session.set({apiKey:key});hasKey=true;
  $('key').value='';$('keyInfo').textContent='Key saved for this browser session. Verified on submission.';
  $('settings').hidden=true;notice('Key stored in this session. It will be checked on submission.');refresh();
 }catch{$('keyInfo').textContent='Could not store key.'}
};
$('forget').onclick=async()=>{await chrome.storage.session.remove('apiKey');hasKey=false;$('key').value='';$('keyInfo').textContent='Key removed.';notice('');refresh()};
$('pasteToggle').onclick=()=>{$('pastePanel').hidden=!$('pastePanel').hidden;if(!$('pastePanel').hidden)$('paste').focus()};
$('add').onclick=()=>{try{add($('paste').value);$('paste').value='';$('pastePanel').hidden=true;notice('')}catch(e){notice(e.message)}};
$('clear').onclick=()=>{rows.length=0;$('list').replaceChildren();$('paste').value='';notice('');changed()};
$('choose').onclick=()=>$('files').click();
async function load(files){
 if(busy||!files.length)return;
 busy=true;changed();const errors=[];
 try{
  for(const f of files){
   try{add(await readFile(f))}catch(e){errors.push(f.name+': '+e.message)}
  }
  notice(errors.join('\n'));
 }finally{busy=false;refresh()}
}
$('files').onchange=()=>{void load(Array.from($('files').files));$('files').value=''};
document.ondragover=e=>{e.preventDefault();$('drop').classList.add('over')};
document.ondragleave=()=>$('drop').classList.remove('over');
document.ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');void load(Array.from(e.dataTransfer.files))};
$('ok').onchange=refresh;
$('reason').oninput=changed;
$('stop').onclick=()=>{stop=true;$('stop').disabled=true};
$('send').onclick=async()=>{
 if(busy||!$('ok').checked||!$('reason').value.trim()||!hasKey)return;
 const batch=pending(), reason=$('reason').value;
 if(!batch.length||!confirm('Send '+batch.length+' complete message(s) directly to Spamhaus? This cannot be undone.'))return;
 busy=true;stop=false;$('stop').hidden=batch.length<2;$('stop').disabled=false;refresh();
 let attempted=0;
 try{
  const {apiKey}=await chrome.storage.session.get('apiKey');
  if(!apiKey){hasKey=false;$('settings').hidden=false;notice('Please enter your key again.');return}
  for(const row of batch){
   if(stop)break;
   notice('Keep this window open. Sending '+(++attempted)+' of '+batch.length+'…');
   row.show('Sending…');
   const result=await submit(apiKey,row.raw,reason);
   row.done=!!result.done;row.show(result.label);
   if(result.stop){stop=true;break}
   if(!stop&&attempted<batch.length)await new Promise(resolve=>setTimeout(resolve,1000));
  }
  notice((stop?'Stopped. ':'Finished. ')+batch.filter(r=>r.done).length+' of '+batch.length+' submitted or already reported. Review each status below.');
 }catch{notice('Interrupted. Check your Spamhaus history before retrying.')}
 finally{busy=false;$('stop').hidden=true;changed()}
};
hasKey=!!(await chrome.storage.session.get('apiKey')).apiKey;
$('settings').hidden=hasKey;refresh();
const tab=Number(location.hash.slice(1));
history.replaceState(null,'',location.pathname);
if(tab)void capture(tab);
