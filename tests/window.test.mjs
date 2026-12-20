import {setupStorage} from './helpers/storage-mock.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../extension/report.html',import.meta.url),'utf8');
const manifest=JSON.parse(fs.readFileSync(new URL('../extension/manifest.json',import.meta.url)));
let seq=0;
const source = (subject='Example')=>'From: sender@example.invalid\r\nDate: 1 Jan 2025\r\nSubject: '+subject+'\r\n\r\nTest message.';
class Element{
  value=''; checked=false; className=''; children=[]; attributes={};
  classList={toggle(){}};
  append(el){this.children.push(el)}
  prepend(el){el.remove();el.parent=this;this.children.unshift(el)}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(el=>el!==this)}
  replaceChildren(){this.children=[]}
  focus(){global.document.activeElement=this}
  setAttribute(k,v){this.attributes[k]=v}
  showModal(){this.open=true}
  close(value){this.returnValue=value;this.open=false;this.onclose?.()}
}
function profile(){
  const state=setupStorage();
  state.local={};
  global.chrome.storage.local={
    get:async k=>({[k]:state.local[k]}),
    set:async values=>Object.assign(state.local,values),
    remove:async k=>delete state.local[k]
  };
  return state;
}
async function launch(state=profile(),installed=manifest){
  const els={};
  for(const [,tag,id,after] of html.matchAll(/<(\w+)\b[^>]*\bid="(\w+)"([^>]*)>/g)){
    const el=els[id]=new Element();
    el.hidden=after.includes('hidden');
    el.tag=tag;
  }
  els.reason.value='I received spam.';
  global.document={createElementNS:(_,tag)=>Object.assign(new Element(),{tag}),getElementById:k=>els[k],createElement:tag=>Object.assign(new Element(),{tag}),
    querySelectorAll:()=>Object.values(els).filter(e=>e.tag==='button'&&!['send','stop','confirmSend','cancelSend'].includes(e.id))};
  for(const [k,v] of Object.entries(els))v.id=k;
  global.history={replaceState(){}};
  global.location={hash:'',pathname:'/report.html'};
  const ctx={els,state,posts:[],checks:0,answers:[],denied:false};
  chrome.runtime.id='local-test';
  chrome.runtime.getManifest=()=>installed;
  chrome.runtime.onMessage.addListener=fn=>{ctx.listener=fn};
  ctx.orgPosts=[];
  ctx.orgAnswers=[];
  ctx.permissions=[];
  chrome.permissions={
    request:async access=>{ctx.permissions.push(access);return !ctx.refuse},
    contains:async()=>!ctx.refuse
  };
  global.fetch=async(url,opts)=>{
    if(url==='https://api.spam.org/v1/report'){
      ctx.orgPosts.push({body:opts.body,auth:opts.headers.Authorization});
      if(!opts.body)return Response.json({success:false,message:'Empty request body. Post the raw message with Content-Type: message/rfc822.'},{status:400});
      const status=ctx.orgAnswers.shift()||200;
      return Response.json({success:status===200,results:{duplicate:false,report_id:'mock',hash:'abc'}},{status});
    }
    if(url.endsWith('/lookup/threats-types')){
      ctx.checks++;
      assert.equal(opts.body,undefined);
      if(ctx.denied)return Response.json({status:401},{status:401});
      return Response.json([{type:'email',code:'spam'}]);
    }
    const payload=JSON.parse(opts.body);
    assert.equal(payload.threat_type,'spam');
    ctx.posts.push(payload.source.object);
    const code=ctx.answers.shift()||200;
    return Response.json(code===200?{id:'receipt'}:{status:code,message:'unable to parse email content'},{status:code});
  };
  await import('../extension/report.mjs?window='+(++seq));
  ctx.add=subject=>{els.paste.value=source(subject);els.add.onclick()};
  ctx.accept=async()=>{els.ok.checked=true;await els.ok.onchange()};
  ctx.save=async()=>{els.key.value='demo';await els.save.onclick()};
  ctx.send=async(confirm=true)=>{
    const done=els.send.onclick();
    assert.equal(els.confirm.open,true);
    (confirm?els.confirmSend:els.cancelSend).onclick();
    await done;
  };
  ctx.capture=async result=>{
    chrome.scripting={executeScript:async()=>[{result}]};
    ctx.listener({capture:42},{id:chrome.runtime.id});
    await new Promise(resolve=>setImmediate(resolve));
  };
  return ctx;
}
async function ready(){
  const ctx=await launch();
  await ctx.save();
  await ctx.accept();
  ctx.els.done.onclick();
  return ctx;
}
const badge=card=>card.children.find(child=>child.className==='badge').textContent;
const subject=card=>card.children[0].children[0].textContent;
function counts(els,total,pending,submitted,failed){
  assert.deepEqual(['count','pending','submitted','failed'].map(id=>Number(els[id].textContent)),[total,pending,submitted,failed]);
}

test('dashboard is outside settings, opens separately, and help keeps the approved order',()=>{
  const dashboard=html.match(/<header>[\s\S]*?<a id="dashboard"[^>]*>/)[0];
  assert.match(dashboard,/href="https:\/\/submit.spamhaus.org\/dashboard\/"/);
  assert.match(dashboard,/target="_blank" rel="noopener noreferrer"/);
  const settings=html.split('id="settings"')[1].split('</section>')[0];
  for(const id of ['key','check','lookup','ok','done','forget'])assert.ok(settings.includes('id="'+id+'"'));
  const help=html.split('<details id="help">')[1].split('</details>')[0];
  assert.doesNotMatch(help,/150 KB|portal/);
  assert.equal((help.match(/<ol>/g)||[]).length,2);
  for(const part of help.split('<ol>').slice(1))assert.match(part,/Auto-capture[\s\S]*Copy and paste[\s\S]*Download/);
  assert.ok(html.includes('Close this window to clear the queue.'));
  assert.doesNotMatch(html,/Capture sample|onclick=|<style>/);
});

test('session, saved key, check and removal remain independent of terms and queue',async()=>{
  const ctx=await launch(), {els,state}=ctx;
  assert.equal(els.settings.hidden,false);
  await ctx.save();
  assert.equal(els.keyText.textContent,'Key in session');
  assert.equal(els.remember.checked,false);
  els.remember.checked=true;
  await els.save.onclick();
  assert.equal(els.key.value,'');
  assert.deepEqual(state.session,{});
  await ctx.accept();
  ctx.add('Private message');
  const next=await launch(state), n=next.els;
  assert.equal(n.keyText.textContent,'Key saved');
  assert.equal(n.remember.checked,true);
  assert.equal(n.settings.hidden,true);
  assert.equal(n.ok.checked,true);
  counts(n,0,0,0,0);
  n.keyToggle.onclick();
  assert.equal(n.settings.hidden,false);
  await n.check.onclick();
  assert.equal(next.checks,1);assert.equal(next.posts.length,0);
  assert.match(n.lookup.textContent,/Connected.*spam/);
  assert.equal(n.lookup.className,'ok');
  await n.forget.onclick();
  assert.deepEqual(state.session,{});assert.equal(state.record,undefined);
  assert.deepEqual(state.local,{spamhausTermsAccepted:true});
  assert.equal(n.ok.checked,true);
  n.ok.checked=false;await n.ok.onchange();
  assert.equal((await launch(state)).els.ok.checked,false);
});

test('terms start unchecked, confirmation can be cancelled, failed lookup sends nothing',async()=>{
  const ctx=await launch(), {els}=ctx;
  await ctx.save();
  els.done.onclick();
  ctx.add('First');
  assert.equal(els.send.disabled,true);
  assert.equal(els.reviewTerms.hidden,false);
  await els.send.onclick();
  assert.equal(ctx.checks,0);
  els.reviewTerms.onclick();
  assert.equal(els.settings.hidden,false);
  await ctx.accept();
  els.done.onclick();
  assert.equal(els.send.disabled,false);
  await ctx.send(false);assert.equal(ctx.checks,0);
  ctx.denied=true;
  await ctx.send();
  assert.equal(ctx.posts.length,0);
  assert.match(els.notice.textContent,/No email sent/);
  assert.equal(els.ok.checked,true);
  counts(els,1,1,0,0);
});

test('newest first, duplicate protection and prior submissions never sent again',async()=>{
  const ctx=await ready(), {els}=ctx;
  ctx.add('First');ctx.add('First');
  assert.equal(els.list.children.length,1);
  await ctx.send();
  assert.equal(els.send.textContent,'All reports submitted');
  assert.equal(els.notice.className,'ok');
  assert.equal(els.ok.checked,true);
  ctx.add('Second');
  counts(els,2,1,1,0);
  assert.equal(subject(els.list.children[0]),'Second');
  assert.equal(els.send.textContent,'Send 1 report to Spamhaus');
  ctx.answers.push(208);
  await ctx.send();
  assert.deepEqual(ctx.posts,[source('First'),source('Second')]);
  counts(els,2,0,2,0);
  assert.equal(badge(els.list.children[0]),'Spamhaus · Already reported');
  assert.equal(badge(els.list.children[1]),'Spamhaus · Submitted');
  assert.equal(els.send.disabled,true);
  els.list.children[0].children[0].children[1].onclick();
  counts(els,1,0,1,0);
  els.clear.onclick();
  assert.equal(els.clearDialog.open,true);
  els.clearConfirm.onclick();
  counts(els,0,0,0,0);assert.equal(els.ok.checked,true);
});

test('failed batch stops, retains error, counts retries, and does not resend successes',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Already done');await ctx.send();
  ctx.add('Older');ctx.add('Newest');
  ctx.answers.push(429);
  await ctx.send();
  counts(els,3,1,1,1);
  assert.equal(badge(els.list.children[0]),'Spamhaus · Failed');
  assert.match(els.notice.textContent,/Rate limited/);
  assert.equal(els.send.textContent,'Send pending and retry failed reports');
  await ctx.send();
  assert.match(els.confirmText.textContent,/1 failed report/);
  assert.deepEqual(ctx.posts,['Already done','Newest','Newest','Older'].map(source));
  counts(els,3,0,3,0);
});

test('capture failure never opens help and successful capture leaves explicit help choice intact',async()=>{
  const ctx=await ready(),{els}=ctx;
  els.help.open=false;
  await ctx.capture({headersOnly:true});
  assert.equal(els.help.open,false);
  assert.match(els.notice.textContent,/Only headers/);
  els.help.open=true;
  await ctx.capture({raw:source('Captured')});
  assert.equal(els.help.open,true);
  counts(els,1,1,0,0);
});

test('paste, file picker and drag and drop retain distinct messages without submitting',async()=>{
  const ctx=await ready(),{els}=ctx;
  assert.equal(els.pastePanel.hidden,true);
  assert.equal(els.filePanel.hidden,true);
  els.pasteToggle.onclick();assert.equal(els.pastePanel.hidden,false);
  els.fileToggle.onclick();assert.equal(els.pastePanel.hidden,true);
  assert.equal(els.filePanel.hidden,false);
  els.files.files=[new File([source('One')],'one.eml'),new File([source('Two')],'two.eml')];
  await els.files.onchange();
  counts(els,2,2,0,0);
  assert.equal(els.filePanel.hidden,true);
  await document.ondrop({preventDefault(){},dataTransfer:{files:[new File([source('Three')],'three.eml')]}});
  const event={clipboardData:{getData:()=>source('Four')},preventDefault(){},target:{closest:()=>true}};
  document.onpaste(event);counts(els,3,3,0,0);
  event.target.closest=()=>false;document.onpaste(event);
  counts(els,4,4,0,0);
  assert.equal(ctx.posts.length,0);
});

test('Stop during a post leaves the remaining rows pending',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Second in line');
  ctx.add('First in line');
  const mock=global.fetch;
  global.fetch=async(url,opts)=>{
    if(opts.method==='POST')els.stop.onclick();
    return mock(url,opts);
  };
  await ctx.send();
  counts(els,2,1,1,0);
  assert.equal(ctx.posts.length,1);
  assert.equal(els.stop.hidden,true);
  assert.equal(els.send.textContent,'Send 1 report to Spamhaus');
});

test('preference read errors do not grant acceptance and write errors are visible',async()=>{
  const state=profile();
  chrome.storage.local.get=async()=>{throw Error('read failure')};
  chrome.storage.local.set=async()=>{throw Error('write failure')};
  const ctx=await launch(state);
  assert.equal(ctx.els.ok.checked,false);
  await ctx.accept();
  assert.match(ctx.els.termsInfo.textContent,/only applies to this window/);
  assert.equal((await launch(state)).els.ok.checked,false);
});

test('SpamCop controls work without API key or terms and stay independent of Spamhaus',async()=>{
  const ctx=await launch(),{els}=ctx;
  const listeners=new Set(), sources=[];
  const event={addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)};
  const tab={id:12,windowId:2,status:'complete',url:'https://www.spamcop.net/'};
  chrome.permissions={request:async()=>true};
  chrome.windows={getLastFocused:async()=>({type:'normal',id:2}),update:async()=>{}};
  chrome.tabs={create:async()=>tab,update:async()=>{},get:async()=>tab,onRemoved:event,onUpdated:event};
  chrome.scripting={executeScript:async ({args})=>{
    if(args)sources.push(args[0]);
    return [{documentId:'example',frameId:0,result:args?'filled':'ready'}];
  }};
  const original=source('=?UTF-8?B?SGVsbG8g4pyo?=')
    .replace('sender@example.invalid','=?UTF-8?Q?Demo_Team?= <sender@example.invalid>');
  els.paste.value=original;
  els.add.onclick();
  const card=els.list.children[0];
  assert.equal(subject(card),'Hello ✨');
  assert.match(card.children.find(el=>el.tag==='small').textContent,/^Demo Team <sender@example\.invalid>/);
  const details=card.children.find(el=>el.tag==='details');
  details.open=true;
  details.ontoggle();
  assert.equal(details.children.at(-1).textContent,original);
  const [button,state]=card.children.find(el=>el.className==='scrow').children;
  const label=button.children[0];
  assert.equal(label.textContent,'Prepare SpamCop');
  assert.equal(els.send.disabled,true);
  await button.onclick();
  assert.equal(label.textContent,'View SpamCop');
  assert.equal(state.textContent,'Tab open');
  assert.equal(badge(card),'Spamhaus · Pending');
  counts(els,1,1,0,0);
  assert.equal(ctx.posts.length,0);
  await ctx.save();await ctx.accept();await ctx.send();
  assert.deepEqual(ctx.posts,[original]);
  assert.equal(badge(card),'Spamhaus · Submitted');
  await button.onclick();
  assert.deepEqual(sources,[original]);
  assert.equal(listeners.size,2);
  card.children[0].children[1].onclick();
  assert.equal(listeners.size,0);
  ctx.add('Next');
  await els.list.children[0].children.at(-1).children[0].onclick();
  els.clear.onclick();
  assert.equal(els.clearDialog.open,true);
  els.clearConfirm.onclick();
  assert.equal(listeners.size,0);
});

test('large SpamCop source remains eligible for Spamhaus',async()=>{
  const ctx=await ready(),{els}=ctx;
  els.paste.value=source()+'A'.repeat(50000);
  els.add.onclick();
  const [button,status]=els.list.children[0].children.at(-1).children;
  assert.equal(button.disabled,true);
  assert.equal(status.textContent,'Too large for SpamCop');
  assert.equal(els.send.disabled,false);
  await ctx.send();
  assert.equal(ctx.posts[0],source()+'A'.repeat(50000));
});

const orgLine=card=>card.children.find(el=>el.className==='orgrow');
const checkbox=card=>orgLine(card).children[0].children[0];
const original=name=>source(name)+' Additional content for the minimum message size.';
function addOrg(ctx,name){
  const {els}=ctx;
  els.paste.value=original(name);
  els.add.onclick();
  const card=els.list.children[0];
  const box=checkbox(card);
  assert.equal(box.disabled,false);
  assert.equal(box.checked,false);
  box.checked=true;
  box.onchange();
  return card;
}
async function enableOrg(ctx){
  const {els}=ctx;
  els.orgKey.value='org-only';
  await els.orgSave.onclick();
  els.orgOk.checked=true;
  await els.orgOk.onchange();
}
test('Spam.org is optional, default off, disabled and unchecked without a key or acceptance',async()=>{
  const ctx=await ready(),{els}=ctx;
  els.paste.value=original('First');els.add.onclick();
  const card=els.list.children[0],box=checkbox(card);
  assert.equal(box.disabled,true);
  assert.equal(box.checked,false);
  assert.equal(orgLine(card).children[2].hidden,false);
  orgLine(card).children[2].onclick();
  assert.equal(document.activeElement,els.orgKey);
  els.orgKey.value='org-only';
  els.orgKey.oninput();
  assert.equal(els.orgCheck.disabled,false);
  await els.orgCheck.onclick();
  assert.deepEqual(ctx.orgPosts,[{body:'',auth:'Bearer org-only'}]);
  assert.equal(els.orgLookup.className,'ok');
  assert.equal(box.disabled,true);
  assert.equal(ctx.state.session.spamorgApiKey,undefined);
  await els.orgSave.onclick();
  assert.equal(box.disabled,true);
  els.orgOk.checked=true;await els.orgOk.onchange();
  assert.equal(box.disabled,false);
  assert.equal(box.checked,false);
  box.checked=true;box.onchange();
  els.orgOk.checked=false;await els.orgOk.onchange();
  assert.equal(box.checked,false);
  assert.equal(box.disabled,true);
  els.orgOk.checked=true;await els.orgOk.onchange();
  assert.equal(box.checked,false);
  box.checked=true;box.onchange();
  await els.orgForget.onclick();
  assert.equal(box.disabled,true);
  assert.equal(box.checked,false);
  assert.deepEqual(ctx.state.session,{apiKey:'demo'});
  await ctx.send();
  assert.equal(ctx.orgPosts.length,1);
  await enableOrg(ctx);
  assert.equal(box.disabled,true);
  assert.equal(box.checked,false);
});
test('optional access denial blocks only Spam.org and no credentials leave the device',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.refuse=true;
  await enableOrg(ctx);
  await els.orgCheck.onclick();
  assert.deepEqual(ctx.permissions[0],{origins:['https://api.spam.org/*']});
  assert.equal(ctx.orgPosts.length,0);
  assert.equal(ctx.state.session.spamorgApiKey,undefined);
  ctx.add('Spamhaus only');
  await ctx.send();
  assert.equal(ctx.posts.length,1);
});
test('Spamhaus failure gates Spam.org, 208 permits the selected second step, retries never repeat either success',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const card=addOrg(ctx,'A');
  ctx.answers.push(400,208);
  await ctx.send(false);
  assert.equal(ctx.posts.length,0);
  assert.equal(ctx.orgPosts.length,0);
  await ctx.send();
  counts(els,1,0,0,1);
  assert.equal(ctx.orgPosts.length,0);
  assert.equal(orgLine(card).children[1].textContent,'Waiting for Spamhaus');
  ctx.orgAnswers.push(400);
  await ctx.send();
  assert.equal(els.hausRetry.textContent,'1');
  assert.equal(els.orgNew.textContent,'1');
  assert.equal(badge(card),'Spamhaus · Already reported');
  assert.equal(checkbox(card).disabled,true);
  assert.equal(checkbox(card).checked,true);
  assert.equal(els.send.textContent,'Retry 1 failed report');
  assert.equal(els.reasonArea.hidden,true);
  els.reason.value='';
  await ctx.send();
  assert.equal(ctx.checks,2);
  assert.equal(ctx.posts.length,2);
  assert.deepEqual(ctx.orgPosts,Array(2).fill({body:original('A'),auth:'Bearer org-only'}));
  counts(els,1,0,1,0);
  assert.equal(els.send.disabled,true);
});
test('paused retries survive key removal, new reports, restoring access and a mixed batch',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const first=addOrg(ctx,'First');
  ctx.orgAnswers.push(429);
  await ctx.send();
  await els.orgForget.onclick();
  assert.equal(checkbox(first).checked,false);
  assert.equal(checkbox(first).disabled,true);
  assert.equal(els.send.disabled,true);
  ctx.add('Second');await ctx.send();
  assert.equal(ctx.orgPosts.length,1);
  counts(els,2,0,1,1);
  await enableOrg(ctx);
  assert.equal(checkbox(first).checked,true);
  addOrg(ctx,'Third');
  assert.equal(els.send.textContent,'Send pending and retry failed reports');
  await ctx.send();
  assert.equal(els.hausNew.textContent,'1');
  assert.equal(els.orgNew.textContent,'1');
  assert.equal(els.orgRetry.textContent,'1');
  assert.deepEqual(ctx.posts,[original('First'),source('Second'),original('Third')]);
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),['First','Third','First'].map(original));
  counts(els,3,0,3,0);
});
test('new arrivals during confirmation and sending stay out of that batch',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'Original');
  const pending=els.send.onclick();
  await ctx.capture({raw:original('After dialog')});
  const mock=global.fetch;
  global.fetch=async(url,opts)=>{
    if(url.endsWith('/add/email'))await ctx.capture({raw:original('During send')});
    return mock(url,opts);
  };
  els.confirmSend.onclick();
  await pending;
  counts(els,3,2,1,0);
  assert.deepEqual(ctx.posts,[original('Original')]);
  assert.equal(ctx.orgPosts.length,1);
});
test('a new Spamhaus lookup failure cannot block previously accepted Spam.org retries',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'Accepted');
  ctx.orgAnswers.push(400);
  await ctx.send();
  addOrg(ctx,'New');
  ctx.denied=true;
  await ctx.send();
  counts(els,2,1,1,0);
  assert.deepEqual(ctx.posts,[original('Accepted')]);
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),[original('Accepted'),original('Accepted')]);
});
test('stopping between services leaves only the selected second step to complete',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'One');
  const fetchMock=global.fetch;
  global.fetch=async(url,opts)=>{
    if(url.endsWith('/add/email'))els.stop.onclick();
    return fetchMock(url,opts);
  };
  await ctx.send();
  counts(els,1,1,0,0);
  assert.equal(ctx.orgPosts.length,0);
  await ctx.send();
  assert.equal(ctx.posts.length,1);
  assert.equal(ctx.orgPosts.length,1);
  counts(els,1,0,1,0);
});
test('one bad original waits while an unrelated message completes both steps',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'Good');
  const rejected=addOrg(ctx,'Bad');
  ctx.answers.push(400);
  await ctx.send();
  assert.equal(orgLine(rejected).children[1].textContent,'Waiting for Spamhaus');
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),[original('Good')]);
  counts(els,2,0,1,1);
  await ctx.send();
  assert.deepEqual(ctx.posts,['Bad','Good','Bad'].map(original));
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),['Good','Bad'].map(original));
  counts(els,2,0,2,0);
});

test('saved optional key, permissions and terms restore independently without restoring messages',async()=>{
  const ctx=await ready(),{els,state}=ctx;
  els.orgRemember.checked=true;
  await enableOrg(ctx);
  addOrg(ctx,'Test');
  const reopened=await launch(state);
  counts(reopened.els,0,0,0,0);
  assert.equal(reopened.els.orgKeyText.textContent,'Key saved');
  assert.equal(reopened.els.orgOk.checked,true);
  assert.equal(reopened.els.orgRemember.checked,true);
  addOrg(reopened,'Another');
  await reopened.els.forget.onclick();
  assert.equal(checkbox(reopened.els.list.children[0]).checked,false);
  assert.equal(reopened.els.send.disabled,true);
  assert.equal(reopened.els.orgKeyText.textContent,'Key saved');
});

test('clear confirmation protects a message captured after opening the dialog',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('First');
  els.clear.onclick();
  await ctx.capture({raw:original('Second')});
  els.clearConfirm.onclick();
  counts(els,2,2,0,0);
});

test('both service links and credentials are distinct and the wire-up has no duplicate controls',()=>{
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const [,ref] of html.matchAll(/(?:for|aria-controls|aria-labelledby|aria-describedby)="([^"]+)"/g)){
    assert.ok(ids.includes(ref),ref);
  }
  for(const [,tag] of html.matchAll(/(<a\s+[^>]*>)/g)){
    assert.match(tag,/href="https:\/\//);
    assert.match(tag,/target="_blank" rel="noopener noreferrer"/);
  }
  assert.ok(html.includes('https://www.spam.org/complaints?f=mine'));
  const settings=html.split('id="settings"')[1].split('</section>')[0];
  for(const id of ['orgKey','orgCheck','orgOk','orgRemember','orgForget','orgSave']){
    assert.ok(settings.includes('id="'+id+'"'));
  }
  assert.match(manifest.content_security_policy.extension_pages,/connect-src https:\/\/submit.spamhaus.org https:\/\/api.spam.org;/);
});

test('footer and About show the installed version even for unpublished builds',async()=>{
  for(const version of [manifest.version,'9.8.7.6']){
    const {els}=await launch(profile(),{...manifest,version});
    assert.equal(els.footerVersion.textContent,'v'+version);
    assert.equal(els.aboutVersion.textContent,'v'+version);
    assert.equal(els.copyrightName.textContent,'Sean Wohlgemuth');
  }
  const footer=html.match(/<footer>[\s\S]*?<\/footer>/)[0];
  assert.match(footer,/About<\/button>\s*· <span id="footerVersion"><\/span> · Close this window/);
  assert.doesNotMatch(footer,/<a\b/);
  const about=html.match(/<dialog id="about"[\s\S]*?<\/dialog>/)[0];
  assert.match(about,/<dd id="aboutVersion"><\/dd>/);
  assert.doesNotMatch(about,/<dt>Author|Check for updates|\/releases\/tag\//i);
  const repo='https://github.com/seanwo/MailReport';
  assert.deepEqual([...about.matchAll(/<a href="([^"]+)"/g)].map(m=>m[1]),[
    'https://github.com/seanwo',repo+'/blob/main/LICENSE',repo,
    repo+'/releases',repo+'/issues',repo+'#privacy--security'
  ]);
});

test('About opens and closes without changing the queue, contacting a service or saving data',async()=>{
  const ctx=await ready(),{els,state}=ctx;
  ctx.add('Keep this original');
  const card=els.list.children[0];
  const prefs=structuredClone([state.session,state.local]);
  let requests=0;
  global.fetch=async()=>{requests++;throw Error('Unexpected request')};
  for(const close of [els.closeAbout.onclick,els.dismissAbout.onclick,()=>els.about.close()]){
    els.openAbout.onclick();
    assert.equal(els.about.open,true);
    close();
    assert.equal(els.about.open,false);
    assert.equal(document.activeElement,els.openAbout);
    assert.equal(els.list.children[0],card);
    counts(els,1,1,0,0);
  }
  assert.equal(requests,0);
  assert.deepEqual(ctx.permissions,[]);
  assert.deepEqual([state.session,state.local],prefs);
});
