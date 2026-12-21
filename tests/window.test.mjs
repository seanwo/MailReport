import {setupStorage} from './helpers/storage-mock.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {visibleSource} from '../extension/core.mjs';

const html=fs.readFileSync(new URL('../extension/report.html',import.meta.url),'utf8');
const manifest=JSON.parse(fs.readFileSync(new URL('../extension/manifest.json',import.meta.url)));
let seq=0;
const source = (subject='Example')=>'From: sender@example.invalid\r\nDate: 1 Jan 2025\r\nSubject: '+subject+'\r\n\r\nTest message.';
class Element{
  value=''; checked=false; className=''; children=[]; attributes={};
  classList={toggle(){}};
  style={};scrollTop=0;offsetTop=0;
  removeAttribute(k){delete this.attributes[k]}
  getBoundingClientRect(){return {left:20,width:16,top:50,bottom:66}}
  contains(target){return target===this||this.children.some(c=>c.contains(target))}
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
  global.innerWidth=520;
  global.innerHeight=743;
  const els={};
  for(const [,id,after] of html.matchAll(/<\w+\b[^>]*\bid="(\w+)"([^>]*)>/g)){
    const el=els[id]=new Element();
    el.hidden=after.includes('hidden');
  }
  for(const id of ['privacy','confirmTitle','confirmSend']){
    els[id].textContent=html.match(new RegExp('id="'+id+'"[^>]*>([^<]+)'))[1];
  }
  global.document={createElementNS:(_,tag)=>Object.assign(new Element(),{tag}),getElementById:k=>els[k],createElement:tag=>Object.assign(new Element(),{tag})};
  global.history={replaceState(){}};
  global.location={hash:'',pathname:'/report.html'};
  const ctx={els,state,posts:[],checks:0,answers:[],denied:false};
  chrome.runtime.id='local-test';
  chrome.runtime.getManifest=()=>installed;
  chrome.runtime.onMessage.addListener=fn=>{ctx.listener=fn};
  ctx.orgPosts=[];
  ctx.orgChecks=[];
  ctx.orgAnswers=[];
  ctx.permissions=[];
  chrome.permissions={
    request:async access=>{ctx.permissions.push(access);return !ctx.refuse},
    contains:async()=>!ctx.refuse
  };
  global.fetch=async(url,opts)=>{
    if(url==='https://api.spam.org/v1/report'){
      (opts.body?ctx.orgPosts:ctx.orgChecks).push({body:opts.body,auth:opts.headers.Authorization});
      if(!opts.body&&ctx.orgCheckStatus)return Response.json({},{status:ctx.orgCheckStatus});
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
    ctx.lastReason=payload.reason;
    const code=ctx.answers.shift()||200;
    return Response.json(code===200?{id:'receipt'}:{status:code,message:'unable to parse email content'},{status:code});
  };
  await import('../extension/report.mjs?window='+(++seq));
  ctx.add=subject=>{els.paste.value=source(subject);els.add.onclick()};
  ctx.accept=async()=>{els.ok.checked=true;await els.ok.onchange()};
  ctx.save=async()=>{els.key.value='demo';els.key.oninput();await els.save.onclick()};
  ctx.send=async(confirm=true)=>{
    const done=els.send.onclick();
    assert.equal(els.confirm.open,true);
    assert.equal(els.confirmTitle.textContent,'Submit reports?');
    assert.equal(els.confirmSend.textContent,'Confirm Submission');
    assert.equal(els.send.textContent,'Submit Reports');
    assert.equal(els.send.disabled,true);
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
function find(el,predicate){
  if(predicate(el))return el;
  for(const child of el.children){
    const match=find(child,predicate);
    if(match)return match;
  }
}
const badge=card=>find(card,child=>child.className==='badge').textContent;
const subject=card=>card.children[0].children[0].textContent;
function counts(els,total,pending,submitted,failed){
  assert.deepEqual(['count','pending','submitted','failed'].map(id=>Number(els[id].textContent)),[total,pending,submitted,failed]);
}

test('dashboard is outside settings, opens separately, and help keeps the approved order',()=>{
  const dashboard=html.match(/<header>[\s\S]*?<a id="dashboard"[^>]*>/)[0];
  assert.match(dashboard,/href="https:\/\/submit.spamhaus.org\/dashboard\/"/);
  assert.match(dashboard,/target="_blank" rel="noopener noreferrer"/);
  const settings=html.split('id="settings"')[1].split('</section>')[0];
  for(const id of ['key','check','lookup','ok','forget'])assert.ok(settings.includes('id="'+id+'"'));
  assert.match(html,/<header>[\s\S]*id="done" hidden[\s\S]*<\/header>/);
  const help=html.split('id="help"')[1].split('</section>')[0];
  assert.doesNotMatch(help,/150 KB|portal/);
  assert.equal((help.match(/<ol>/g)||[]).length,2);
  for(const part of help.split('<ol>').slice(1))assert.match(part,/Capture[\s\S]*Paste source[\s\S]*Import \.eml/);
  assert.ok(html.includes('Close this window to clear the queue.'));
  assert.doesNotMatch(html,/Capture sample|onclick=|<style>/);
});

test('session, saved key, check and removal remain independent of terms and queue',async()=>{
  const ctx=await launch(), {els,state}=ctx;
  assert.equal(els.settings.hidden,false);
  await ctx.save();
  assert.equal(els.keyText.textContent,'In session');
  assert.equal(els.remember.checked,false);
  els.remember.checked=true;
  await els.remember.onchange();
  assert.equal(ctx.checks,1);
  assert.equal(els.key.value,'');
  assert.deepEqual(state.session,{});
  await ctx.accept();
  ctx.add('Private message');
  const next=await launch(state), n=next.els;
  assert.equal(n.keyText.textContent,'Saved on device');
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
  assert.equal(els.send.disabled,false);
  assert.equal(els.send.textContent,'Review Settings');
  assert.equal(els.reviewTerms.hidden,true);
  await els.send.onclick();
  assert.equal(ctx.checks,1);
  assert.equal(els.confirm.open,undefined);
  assert.equal(document.activeElement,els.ok);
  assert.equal(els.settings.hidden,false);
  await ctx.accept();
  els.done.onclick();
  assert.equal(els.send.disabled,false);
  await ctx.send(false);assert.equal(ctx.checks,1);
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
  assert.equal(els.send.textContent,'All Reports Submitted');
  assert.equal(els.notice.className,'ok');
  assert.equal(els.notice.textContent,'✓ Report submitted.');
  assert.equal(els.ok.checked,true);
  ctx.add('Second');
  counts(els,2,1,1,0);
  assert.equal(subject(els.list.children[0]),'Second');
  assert.equal(els.send.textContent,'Submit Reports');
  ctx.answers.push(208);
  await ctx.send();
  assert.deepEqual(ctx.posts,[source('First'),source('Second')]);
  counts(els,2,0,2,0);
  assert.equal(badge(els.list.children[0]),'Spamhaus · Already reported');
  assert.equal(els.notice.textContent,'✓ All 2 reports submitted.');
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
  assert.match(els.notice.textContent,/^1 submitted · 1 failed · 1 pending/);
  assert.match(els.notice.textContent,/Rate limited/);
  assert.equal(els.send.textContent,'Submit Reports');
  await ctx.send();
  assert.match(els.confirmText.textContent,/1 failed report/);
  assert.match(els.confirmText.textContent,/check the Spamhaus Dashboard first/);
  assert.deepEqual(ctx.posts,['Already done','Newest','Newest','Older'].map(source));
  counts(els,3,0,3,0);
});

test('capture failure never opens help and successful capture leaves explicit help choice intact',async()=>{
  const ctx=await ready(),{els}=ctx;
  assert.equal(els.help.hidden,true);
  await ctx.capture({headersOnly:true});
  assert.equal(els.help.hidden,true);
  assert.match(els.notice.textContent,/Only headers/);
  els.emptyGuide.onclick();
  await ctx.capture({raw:source('Captured')});
  assert.equal(els.help.hidden,false);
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
  assert.equal(els.notice.textContent,'✓ 2 added.');
  assert.ok(els.list.children.every(card=>card.attributes['data-capture']==='added'));
  await document.ondrop({preventDefault(){},dataTransfer:{files:[new File([source('Three')],'three.eml')]}});
  assert.equal(els.notice.textContent,'✓ Message added.');
  assert.equal(els.list.children[0].attributes['data-capture'],'added');
  const event={clipboardData:{getData:()=>source('Four')},preventDefault(){},target:{closest:()=>true}};
  document.onpaste(event);counts(els,3,3,0,0);
  event.target.closest=()=>false;document.onpaste(event);
  counts(els,4,4,0,0);
  assert.equal(els.notice.textContent,'✓ Message added.');
  assert.equal(els.list.children[0].attributes['data-capture'],'added');
  assert.equal(ctx.posts.length,0);
});

test('confirmed batches show progress without a manual stop control',async()=>{
  const ctx=await ready(),{els}=ctx;
  assert.equal(els.send.textContent,'Submit Reports');
  assert.equal(els.send.disabled,true);
  ctx.add('Second in line');
  ctx.add('First in line');
  assert.equal(els.stop,undefined);
  const mock=global.fetch,progress=[];
  global.fetch=async(url,opts)=>{
    if(opts.method==='POST')progress.push([els.progress.hidden,els.progress.value,els.progress.max,els.send.disabled,els.send.textContent,els.progressText.textContent]);
    return mock(url,opts);
  };
  await ctx.send();
  assert.deepEqual(progress,[
    [false,1,2,true,'Submitting…','Submitting 1 of 2 messages… 50% · Keep this window open.'],
    [false,2,2,true,'Submitting…','Submitting 2 of 2 messages… 100% · Keep this window open.']
  ]);
  assert.equal(els.progressText.textContent,'');
  assert.equal(els.progress.hidden,true);
  assert.deepEqual(ctx.posts,['First in line','Second in line'].map(source));
  counts(els,2,0,2,0);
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
  chrome.permissions={contains:async()=>true};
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
  const details=find(card,el=>el.tag==='details');
  details.open=true;
  details.ontoggle();
  assert.equal(details.children.at(-1).textContent,original);
  const [controls,state]=card.children.find(el=>el.className==='scrow').children;
  const button=controls.children[0];
  const label=button.children[0];
  assert.equal(label.textContent,'Prepare SpamCop');
  assert.equal(button.className,'scbutton');
  assert.equal(els.send.textContent,'Review Settings');
  assert.equal(els.send.disabled,false);
  await button.onclick();
  assert.equal(label.textContent,'View SpamCop');
  assert.equal(button.className,'scbutton open');
  assert.equal(state.textContent,'Form filled');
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
  await els.list.children[0].children.at(-1).children[0].children[0].onclick();
  els.clear.onclick();
  assert.equal(els.clearDialog.open,true);
  els.clearConfirm.onclick();
  assert.equal(listeners.size,0);
});

test('large SpamCop source remains eligible for Spamhaus',async()=>{
  const ctx=await ready(),{els}=ctx;
  els.paste.value=source()+'A'.repeat(50000);
  els.add.onclick();
  const [controls,status]=els.list.children[0].children.at(-1).children;
  const button=controls.children[0];
  assert.equal(button.disabled,true);
  assert.equal(status.textContent,'Too large for SpamCop');
  assert.equal(els.send.disabled,false);
  await ctx.send();
  assert.equal(ctx.posts[0],source()+'A'.repeat(50000));
});

const orgLine=card=>card.children.find(el=>el.className==='orgrow');
const checkbox=card=>find(orgLine(card),el=>el.tag==='input');
function assertOrgOutcome(card,label){
  const [option,hint,config]=orgLine(card).children;
  const [choice,outcome,info]=option.children;
  assert.equal(choice.hidden,true);
  assert.equal(checkbox(card).disabled,true);
  assert.equal(outcome.hidden,false);
  assert.equal(outcome.attributes.role,'status');
  assert.equal(outcome.textContent,'Spam.org · '+label);
  assert.equal(hint.hidden,true);
  assert.equal(config.hidden,true);
  assert.equal(info.attributes['aria-label'],'Why use Spam.org?');
}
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
  els.orgKey.oninput();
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
  assert.equal(els.orgCheck.hidden,true);
  assert.equal(els.orgSave.disabled,false);
  assert.equal(ctx.state.session.spamorgApiKey,undefined);
  await els.orgSave.onclick();
  assert.deepEqual(ctx.orgChecks,[{body:'',auth:'Bearer org-only'}]);
  assert.equal(els.orgLookup.className,'ok');
  assert.deepEqual(ctx.permissions,[]);
  assert.equal(box.disabled,true);
  assert.equal(ctx.state.session.spamorgApiKey,'org-only');
  assert.equal(els.orgCheck.hidden,false);
  assert.equal(els.orgSave.hidden,true);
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
  assert.equal(ctx.orgPosts.length,0);
  assert.equal(ctx.orgChecks.length,1);
  await enableOrg(ctx);
  assert.equal(box.disabled,true);
  assert.equal(box.checked,false);
});
test('restricted site access blocks only Spam.org without requesting permissions or sending credentials',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.refuse=true;
  await enableOrg(ctx);
  assert.equal(els.orgCheck.hidden,true);
  assert.equal(ctx.orgChecks.length,0);
  assert.deepEqual(ctx.permissions,[]);
  assert.match(els.orgKeyInfo.textContent,/api\.spam\.org/);
  assert.equal(ctx.orgPosts.length,0);
  assert.equal(ctx.state.session.spamorgApiKey,undefined);
  ctx.add('Spamhaus only');
  await ctx.send();
  assert.equal(ctx.posts.length,1);
});
test('a blank Spamhaus receipt pauses delivery without unlocking Spam.org',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'Blank receipt');
  const respond=global.fetch;
  global.fetch=async(url,opts)=>url.endsWith('/add/email')?Response.json({id:'  \t '}):respond(url,opts);
  await ctx.send();
  counts(els,1,0,0,1);
  assert.match(els.notice.textContent,/Unconfirmed/);
  assert.equal(ctx.orgPosts.length,0);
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
  assert.equal(orgLine(card).children[0].children[0].hidden,false);
  assert.equal(checkbox(card).disabled,false);
  ctx.orgAnswers.push(400);
  await ctx.send();
  assert.equal(els.hausRetry.textContent,'1');
  assert.equal(els.orgNew.textContent,'1');
  assert.equal(badge(card),'Spamhaus · Already reported');
  assertOrgOutcome(card,'Failed');
  assert.equal(checkbox(card).checked,true);
  assert.equal(els.send.textContent,'Submit Reports');
  assert.match(els.reasons.textContent,/Spamhaus .*unsolicited email/);
  assert.match(els.reasons.textContent,/Spam.org — Not Subscribed/);
  await ctx.send();
  assert.equal(els.reasons.textContent,'Spam.org — Not Subscribed');
  assert.equal(ctx.checks,3);
  assert.equal(ctx.posts.length,2);
  assert.deepEqual(ctx.orgPosts,Array(2).fill({body:original('A'),auth:'Bearer org-only'}));
  counts(els,1,0,1,0);
  assert.equal(els.send.disabled,true);
});
test('Spamhaus acceptance replaces an unselected choice with a status and keeps help available',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const card=addOrg(ctx,'Choice');
  ctx.answers.push(400);
  await ctx.send();
  const box=checkbox(card);
  assert.equal(box.disabled,false);
  box.checked=false;box.onchange();
  await ctx.send();
  assertOrgOutcome(card,'Not selected');
  find(card,c=>c.attributes['aria-label']==='Why use Spam.org?').onclick();
  assert.equal(els.orgTip.hidden,false);
  assert.deepEqual(ctx.orgPosts,[]);
});

test('restoring a paused report requires confirmation and only retries Spam.org',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const card=addOrg(ctx,'Paused');
  ctx.orgAnswers.push(429);
  await ctx.send();
  assertOrgOutcome(card,'Failed');
  els.keyToggle.onclick();
  await els.orgForget.onclick();
  els.done.onclick();
  assertOrgOutcome(card,'Paused');
  assert.equal(els.send.textContent,'Review Settings');
  els.send.onclick();
  els.orgKey.value='restored';els.orgKey.oninput();
  await els.orgSave.onclick();
  els.done.onclick();
  assertOrgOutcome(card,'Failed');
  assert.equal(els.send.textContent,'Submit Reports');
  assert.equal(ctx.orgPosts.length,1);
  await ctx.send(false);
  assert.equal(els.hausTotal.textContent,'0');
  assert.equal(els.orgRetry.textContent,'1');
  assert.equal(ctx.orgPosts.length,1);
  await ctx.send();
  assertOrgOutcome(card,'Submitted');
  assert.equal(ctx.orgPosts.length,2);
  assert.equal(ctx.orgPosts[1].auth,'Bearer restored');
  assert.deepEqual(ctx.posts,[original('Paused')]);
  assert.equal(els.send.textContent,'All Reports Submitted');
});

test('confirmation names both dashboards when both services have retries',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  ctx.add('Spamhaus failure');
  addOrg(ctx,'Spam.org failure');
  ctx.answers.push(200,400);
  ctx.orgAnswers.push(400);
  await ctx.send();
  counts(els,2,0,0,2);
  await ctx.send();
  assert.match(els.confirmText.textContent,/check the Spamhaus Dashboard and Spam.org My Complaints first/);
});

test('paused retries survive key removal, new reports, restoring access and a mixed batch',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const first=addOrg(ctx,'First');
  ctx.orgAnswers.push(429);
  await ctx.send();
  await els.orgForget.onclick();
  assertOrgOutcome(first,'Paused');
  assert.equal(els.send.textContent,'Review Settings');
  assert.equal(els.send.disabled,false);
  els.send.onclick();
  assert.equal(els.settings.hidden,false);
  assert.equal(document.activeElement,els.orgKey);
  els.done.onclick();
  ctx.add('Second');
  assert.equal(els.send.textContent,'Submit Reports');
  assert.equal(els.reviewTerms.hidden,false);
  await ctx.send();
  assert.equal(ctx.orgPosts.length,1);
  counts(els,2,0,1,1);
  assert.equal(els.notice.textContent,'1 submitted · 1 paused');
  await enableOrg(ctx);
  assert.equal(els.notice.textContent,'1 submitted · 1 failed');
  assertOrgOutcome(first,'Failed');
  assert.equal(checkbox(first).checked,true);
  addOrg(ctx,'Third');
  assert.equal(els.send.textContent,'Submit Reports');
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
  assert.equal(els.notice.textContent,'1 submitted · 2 pending');
  assert.deepEqual(ctx.posts,[original('Original')]);
  assert.equal(ctx.orgPosts.length,1);
});
test('a new Spamhaus lookup failure cannot block previously accepted Spam.org retries',async t=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'Accepted');
  ctx.orgAnswers.push(400);
  await ctx.send();
  addOrg(ctx,'New');
  ctx.denied=true;
  const timers=t.mock.method(global,'setTimeout',fn=>fn());
  await ctx.send();
  assert.equal(timers.mock.callCount(),0);
  assert.equal(els.progress.max,1);
  assert.equal(els.progress.value,1);
  assert.match(els.notice.textContent,/^1 submitted · 1 pending/);
  assert.doesNotMatch(els.notice.textContent,/No email sent/);
  counts(els,2,1,1,0);
  assert.deepEqual(ctx.posts,[original('Accepted')]);
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),[original('Accepted'),original('Accepted')]);
});
test('Spam.org rate limit leaves later second steps pending while Spamhaus continues',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const later=addOrg(ctx,'Later');
  addOrg(ctx,'First');
  ctx.orgAnswers.push(429);
  await ctx.send();
  counts(els,2,1,0,1);
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),[original('First')]);
  assert.deepEqual(ctx.posts,['First','Later'].map(original));
  assertOrgOutcome(later,'Pending');
  await ctx.send();
  assert.equal(ctx.posts.length,2);
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),['First','First','Later'].map(original));
  counts(els,2,0,2,0);
});
test('one bad original waits while an unrelated message completes both steps',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'Good');
  const rejected=addOrg(ctx,'Bad');
  ctx.answers.push(400);
  await ctx.send();
  assert.equal(orgLine(rejected).children[1].textContent,'Waiting for Spamhaus');
  assert.equal(els.notice.textContent,'1 submitted · 1 failed');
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
  assert.equal(reopened.els.orgKeyText.textContent,'Saved on device');
  assert.equal(reopened.els.orgOk.checked,true);
  assert.equal(reopened.els.orgKey.placeholder,'Enter a new key to replace the current key');
  assert.equal(reopened.els.orgRemember.checked,true);
  addOrg(reopened,'Another');
  await reopened.els.forget.onclick();
  assert.equal(checkbox(reopened.els.list.children[0]).checked,false);
  assert.equal(reopened.els.send.textContent,'Review Settings');
  assert.equal(reopened.els.send.disabled,false);
  assert.equal(reopened.els.orgKeyText.textContent,'Saved on device');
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

function browser(ctx,tab){
  const captures=[];
  chrome.windows={getLastFocused:async options=>{
    assert.deepEqual(options,{windowTypes:['normal']});
    return {id:12,type:'normal'};
  }};
  chrome.tabs={query:async options=>{
    assert.deepEqual(options,{active:true,windowId:12});
    return [tab];
  }};
  chrome.scripting={executeScript:async({target,func})=>{
    assert.equal(func.name,'visibleSource');
    captures.push(target.tabId);
    return [{result:{raw:original('From browser')}}];
  }};
  return captures;
}

test('toolbar, Capture and injected source reader agree on supported webmail origins',async()=>{
  const ctx=await ready();
  let click;
  const launches=[];
  const worker=fs.readFileSync(new URL('../extension/worker.js',import.meta.url),'utf8');
  vm.runInNewContext(worker,{URL,chrome:{
    action:{onClicked:{addListener:fn=>{click=fn}}},
    runtime:{getURL:path=>path,getContexts:async()=>[]},
    windows:{create:async win=>launches.push(win.url)}
  }});
  const supported=['https://mail.google.com','https://outlook.live.com',
    'https://outlook.office.com','https://outlook.office365.com'];
  const raw=source('Example');
  document.getSelection=()=>raw;
  for(const origin of [...supported,'http://mail.google.com','https://outlook.live.com.invalid','https://example.invalid']){
    const allowed=supported.includes(origin);
    const tab={id:23,url:origin+'/'};
    click(tab);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(launches.pop(),'report.html#'+(allowed?23:0),origin);
    const calls=browser(ctx,tab);
    await ctx.els.capture.onclick();
    assert.deepEqual(calls,allowed?[23]:[],origin);
    location.origin=origin;
    assert.deepEqual(visibleSource(),allowed?{raw}:{},origin);
  }
});

test('overlapping toolbar captures keep both originals and stay busy until both finish',async()=>{
  const ctx=await ready(),{els}=ctx;
  const pending=new Map();
  chrome.scripting={executeScript:({target})=>new Promise(resolve=>pending.set(target.tabId,resolve))};
  for(const id of [41,42])ctx.listener({capture:id},{id:chrome.runtime.id});
  assert.deepEqual([...pending.keys()],[41,42]);
  pending.get(42)([{result:{raw:source('Second')}}]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(els.capture.disabled,true);
  assert.equal(els.captureLabel.textContent,'Detecting…');
  counts(els,1,1,0,0);
  pending.get(41)([{result:{raw:source('First')}}]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(els.capture.disabled,false);
  counts(els,2,2,0,0);
  assert.deepEqual(els.list.children.map(subject).sort(),['First','Second']);
  assert.ok(els.list.children.every(card=>card.attributes['data-capture']==='added'));
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.equal(ctx.posts.length,0);
});

test('Capture uses the active tab of the last normal window and ignores rapid clicks',async()=>{
  const ctx=await ready(),{els}=ctx;
  const calls=browser(ctx,{id:23,url:'https://mail.google.com/mail/u/0/?view=om'});
  const started=els.capture.onclick();
  assert.equal(els.capture.disabled,true);
  assert.equal(els.captureLabel.textContent,'Detecting…');
  els.capture.onclick();
  await started;
  assert.deepEqual(calls,[23]);
  assert.equal(els.capture.disabled,false);
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.equal(els.notice.textContent,'✓ Message added.');
  assert.equal(els.notice.className,'ok');
  const first=els.list.children[0];
  assert.equal(first.attributes['data-capture'],'added');
  await ctx.send();
  ctx.add('Another');
  first.offsetTop=140;
  await ctx.capture({raw:original('From browser')});
  counts(els,2,1,1,0);
  assert.equal(els.list.scrollTop,140);
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.equal(els.notice.textContent,'✓ Already added.');
  assert.equal(els.notice.className,'duplicate');
  assert.equal(first.attributes['data-capture'],'duplicate');
  assert.equal(badge(first),'Spamhaus · Submitted');
  assert.deepEqual(ctx.permissions,[]);
  assert.deepEqual(ctx.posts,[original('From browser')]);
});

test('Settings has no webmail access controls and Outlook capture uses existing access',async()=>{
  const ctx=await ready(),{els}=ctx;
  const calls=browser(ctx,{id:23,url:'https://outlook.live.com/mail/0/'});
  els.keyToggle.onclick();
  assert.doesNotMatch(html,/webmailAccess|grantAccess|Webmail access for Capture/);
  els.done.onclick();
  assert.deepEqual(calls,[]);
  await els.capture.onclick();
  assert.deepEqual(ctx.permissions,[]);
  assert.deepEqual(calls,[23]);
  counts(els,1,1,0,0);
  assert.equal(ctx.posts.length,0);
});

test('masked, unsupported and discarded tabs replace stale notices without reading the page',async()=>{
  for(const tab of [{id:23},{id:23,url:'https://mail.google.com.example.invalid/mail/'},
    {id:23,url:'https://mail.google.com/',discarded:true},undefined]){
    const ctx=await ready(),{els}=ctx;
    const calls=browser(ctx,tab);
    els.paste.value='invalid';els.add.onclick();
    assert.match(els.notice.textContent,/Full email source required/);
    await els.capture.onclick();
    assert.equal(els.access,undefined);
    assert.deepEqual(calls,[]);
    assert.equal(els.capture.disabled,false);
    assert.equal(els.captureLabel.textContent,'Capture');
    assert.match(els.notice.textContent,/No source found/);
    assert.equal(els.notice.className,'error');
    counts(els,0,0,0,0);
    assert.deepEqual(ctx.permissions,[]);
    await ctx.capture({raw:original('Toolbar')});
    counts(els,1,1,0,0);
  }
});


test('capture errors stay local, re-enable the button and never display browser internals',async()=>{
  const ctx=await ready(),{els}=ctx;
  browser(ctx,{id:12,url:'https://mail.google.com/'});
  chrome.scripting.executeScript=async()=>{throw Error('sensitive browser details')};
  await els.capture.onclick();
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.match(els.notice.textContent,/Capture failed/);
  assert.doesNotMatch(els.notice.textContent,/sensitive/);
  assert.equal(els.capture.disabled,false);
  await ctx.capture({large:true});
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.match(els.notice.textContent,/150 KB/);
  await ctx.capture({headersOnly:true});
  assert.match(els.notice.textContent,/Only headers/);
  counts(els,0,0,0,0);
});

test('settings and shared help replace the review view and preserve its queue and scroll',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Keep');
  els.list.scrollTop=73;
  els.keyToggle.onclick();
  assert.equal(els.review.hidden,true);
  assert.equal(els.done.hidden,false);
  assert.equal(els.settings.hidden,false);
  await ctx.capture({raw:original('While in settings')});
  assert.equal(els.settings.hidden,false);
  document.onkeydown({key:'Escape'});
  assert.equal(els.review.hidden,false);
  assert.equal(els.list.scrollTop,73);
  counts(els,2,2,0,0);
  for(const name of ['capture','paste','file']){
    els[name+'Info'].onclick();
    assert.equal(els.infoPanel.hidden,false);
    assert.equal(els[name+'Tip'].hidden,false);
    assert.equal(els.guide.hidden,false);
    els.guide.onclick();
    assert.equal(els.infoPanel.hidden,true);
    assert.equal(els.review.hidden,true);
    assert.equal(els.help.hidden,false);
    els.done.onclick();
    assert.equal(els.help.hidden,true);
    assert.equal(els.list.scrollTop,73);
  }
  const card=els.list.children[0];
  for(const [name,label] of [['haus','About Spamhaus'],['org','Why use Spam.org?'],['cop','Why use SpamCop?']]){
    const info=find(card,c=>c.attributes['aria-label']===label);
    info.onclick();
    assert.equal(els[name+'Tip'].hidden,false);
    assert.equal(els.guide.hidden,true);
    document.onkeydown({key:'Escape'});
    assert.equal(els.infoPanel.hidden,true);
    assert.equal(document.activeElement,info);
  }
  assert.equal(checkbox(card).checked,false);
  assert.deepEqual(ctx.permissions,[]);
  assert.equal(ctx.posts.length,0);
});

test('one privacy disclosure and fixed reasons match the selected services',async()=>{
  const ctx=await ready(),{els}=ctx;
  assert.doesNotMatch(html,/id="reason"/);
  const disclosure='Each report includes the complete original email. Spam.org may share it with the sender and make the subject public. Skip sensitive mail.';
  const reason='I received this unsolicited email and suspect it is spam.';
  ctx.add('First');
  await ctx.send();
  assert.equal(ctx.lastReason,reason);
  assert.equal(els.reasons.textContent,'Spamhaus — '+reason);
  assert.equal(els.warning.textContent,disclosure);
  await enableOrg(ctx);
  addOrg(ctx,'Both');
  await ctx.send();
  assert.equal(els.reasons.textContent,'Spamhaus — '+reason+'\nSpam.org — Not Subscribed');
  assert.equal(els.privacy.textContent,disclosure);
  assert.equal(els.warning.textContent,disclosure);
});

test('Paste source then Capture recognizes different line endings and keeps the pasted original',async()=>{
  const ctx=await ready(),{els}=ctx;
  const pasted=original('From browser').replaceAll('\r\n','\n')+'\n';
  els.paste.value=pasted;
  els.add.onclick();
  const card=els.list.children[0];
  browser(ctx,{id:23,url:'https://mail.google.com/mail/u/0/?view=om'});
  await els.capture.onclick();
  counts(els,1,1,0,0);
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.equal(els.notice.textContent,'✓ Already added.');
  assert.equal(els.notice.className,'duplicate');
  assert.equal(els.list.children[0],card);
  assert.equal(card.attributes['data-capture'],'duplicate');
  await ctx.send();
  assert.deepEqual(ctx.posts,[pasted]);
  await ctx.capture({raw:original('From browser')+'\r\n\r\n'});
  counts(els,1,0,1,0);
  assert.equal(els.send.disabled,true);
});

test('toolbar capture, clipboard, manual paste and file import share one duplicate check',async()=>{
  const ctx=await ready(),{els}=ctx;
  const raw=original('Same message');
  await ctx.capture({raw});
  const copy=raw.replaceAll('\r\n','\n').replace('Same message','Same\n\tmessage');
  document.onpaste({clipboardData:{getData:()=>copy},preventDefault(){},target:{closest:()=>false}});
  els.paste.value=copy;
  els.add.onclick();
  els.files.files=[new File([copy+'\n'],'same.eml')];
  await els.files.onchange();
  counts(els,1,1,0,0);
  await ctx.send();
  assert.deepEqual(ctx.posts,[raw]);
  els.list.children[0].children[0].children[1].onclick();
  await ctx.capture({raw:copy});
  counts(els,1,1,0,0);
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.equal(els.notice.textContent,'✓ Message added.');
  assert.equal(els.notice.className,'ok');
});

test('similar deliveries and reused Message-IDs do not mask distinct messages',async()=>{
  const ctx=await ready(),{els}=ctx;
  const raw='Message-ID: <same@example.invalid>\r\nReceived: by mx1\r\n'+original('Same subject');
  for(const text of [raw,raw.replace('mx1','mx2'),raw.replace('Test message','Test  message'),
    raw.replace('same@','new@'),raw.replace('Test message','Different body')]){
    await ctx.capture({raw:text});
  }
  counts(els,5,5,0,0);
});

test('recapture across formats preserves the original and retries only Spam.org',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const card=addOrg(ctx,'Retry');
  ctx.orgAnswers.push(429);
  await ctx.send();
  await ctx.capture({raw:original('Retry').replaceAll('\r\n','\n')});
  counts(els,1,0,0,1);
  assert.equal(checkbox(card).checked,true);
  await ctx.send();
  assert.deepEqual(ctx.posts,[original('Retry')]);
  assert.match(els.confirmText.textContent,/check Spam.org My Complaints first/);
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),[original('Retry'),original('Retry')]);
});

test('Save & Check Key requires a successful lookup before installing or replacing Spamhaus',async()=>{
  const ctx=await launch(),{els,state}=ctx;
  assert.equal(els.save.disabled,true);
  assert.equal(els.forget.hidden,true);
  assert.equal(els.check.hidden,true);
  ctx.denied=true;
  await ctx.save();
  assert.equal(state.session.apiKey,undefined);
  assert.equal(els.keyText.textContent,'Not configured');
  assert.match(els.lookup.textContent,/denied/);
  ctx.denied=false;
  await ctx.save();
  assert.equal(els.key.value,'');
  assert.equal(els.save.hidden,true);
  assert.equal(els.check.hidden,false);
  assert.equal(els.forget.hidden,false);
  els.key.value='replacement';els.key.oninput();
  assert.equal(els.lookup.textContent,'');
  assert.equal(els.save.hidden,false);
  assert.equal(els.check.hidden,true);
  ctx.denied=true;
  await els.save.onclick();
  assert.equal(state.session.apiKey,'demo');
  assert.match(els.keyInfo.textContent,/unchanged/);
  els.done.onclick();els.keyToggle.onclick();
  assert.equal(els.key.value,'');
  assert.equal(els.lookup.textContent,'');
  assert.equal(els.keyInfo.textContent,'');
  assert.equal(ctx.checks,3);
  assert.equal(ctx.posts.length,0);
});

test('Remember immediately moves only the active key, rolls back on failure and never checks the draft',async()=>{
  const ctx=await ready(),{els,state}=ctx;
  await enableOrg(ctx);
  els.keyToggle.onclick();
  els.key.value='unapplied';els.key.oninput();
  state.failWrite=true;
  els.remember.checked=true;await els.remember.onchange();
  assert.equal(els.remember.checked,false);
  assert.match(els.keyInfo.textContent,/Could not change/);
  assert.equal(state.session.apiKey,'demo');
  state.failWrite=false;
  els.remember.checked=true;await els.remember.onchange();
  assert.equal(els.keyText.textContent,'Saved on device');
  assert.equal(els.key.value,'unapplied');
  assert.equal(state.session.apiKey,undefined);
  assert.equal(state.session.spamorgApiKey,'org-only');
  state.failDelete=true;
  els.remember.checked=false;await els.remember.onchange();
  assert.equal(els.remember.checked,true);
  assert.equal(state.session.apiKey,undefined);
  state.failDelete=false;
  els.remember.checked=false;await els.remember.onchange();
  assert.equal(els.keyText.textContent,'In session');
  assert.equal(state.session.apiKey,'demo');
  els.orgRemember.checked=true;await els.orgRemember.onchange();
  assert.equal(els.orgKeyText.textContent,'Saved on device');
  assert.deepEqual(state.session,{apiKey:'demo'});
  els.orgRemember.checked=false;await els.orgRemember.onchange();
  assert.equal(state.session.spamorgApiKey,'org-only');
  assert.equal(ctx.checks,1);
  assert.equal(ctx.orgChecks.length,1);
  assert.equal(ctx.posts.length+ctx.orgPosts.length,0);
});

test('invalid and inconclusive Spam.org checks never block a Spamhaus-only report',async()=>{
  for(const status of [401,503]){
    const ctx=await ready(),{els,state}=ctx;
    ctx.orgCheckStatus=status;
    await enableOrg(ctx);
    assert.equal(els.orgLookup.className,'error');
    assert.equal(state.session.spamorgApiKey,undefined);
    ctx.add('Spamhaus only');
    assert.equal(els.send.textContent,'Submit Reports');
    await ctx.send();
    assert.deepEqual(ctx.posts,[source('Spamhaus only')]);
    assert.deepEqual(ctx.orgChecks,[{body:'',auth:'Bearer org-only'}]);
    assert.deepEqual(ctx.orgPosts,[]);
  }
});

test('failed Spam.org replacement preserves the saved key and Check API rechecks only that key',async()=>{
  const ctx=await ready(),{els,state}=ctx;
  await enableOrg(ctx);
  els.keyToggle.onclick();
  els.orgKey.value='replacement';els.orgKey.oninput();
  ctx.orgCheckStatus=503;
  await els.orgSave.onclick();
  assert.equal(state.session.spamorgApiKey,'org-only');
  assert.equal(els.orgLookup.className,'error');
  els.done.onclick();els.keyToggle.onclick();
  ctx.orgCheckStatus=0;
  await els.orgCheck.onclick();
  assert.match(els.orgLookup.textContent,/appears valid/);
  assert.deepEqual(ctx.orgChecks.map(c=>c.auth),['Bearer org-only','Bearer replacement','Bearer org-only']);
  assert.deepEqual(ctx.orgPosts,[]);
});

test('an incomplete rollback blocks use of ambiguous credentials until Forget Key clears both copies',async()=>{
  const ctx=await ready(),{els,state}=ctx;
  ctx.add('Pending');
  const remove=chrome.storage.session.remove;
  chrome.storage.session.remove=async()=>{throw Error('cannot remove')};
  state.failDelete=true;
  els.remember.checked=true;await els.remember.onchange();
  assert.equal(els.keyText.textContent,'Storage error');
  assert.match(els.keyInfo.textContent,/Forget Key/);
  assert.equal(els.send.textContent,'Review Settings');
  assert.equal(els.forget.disabled,false);
  assert.equal(els.remember.disabled,true);
  chrome.storage.session.remove=remove;
  state.failDelete=false;
  await els.forget.onclick();
  assert.equal(state.record,undefined);
  assert.equal(state.session.apiKey,undefined);
  assert.equal(els.keyText.textContent,'Not configured');
});

test('a denied lookup skips every blocked dual-service row without progress or delays',async t=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  for(const name of ['One','Two','Three'])addOrg(ctx,name);
  ctx.denied=true;
  const timers=t.mock.method(global,'setTimeout',fn=>fn());
  await ctx.send();
  assert.equal(timers.mock.callCount(),0);
  assert.equal(els.progress.hidden,true);
  assert.equal(els.progress.value,'');
  assert.match(els.notice.textContent,/^3 pending\nSpamhaus · Lookup denied.*No email sent/);
  assert.deepEqual(ctx.posts,[]);
  assert.deepEqual(ctx.orgPosts,[]);
});

test('mid-batch pause skips blocked rows and spaces only the independently eligible retry',async t=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'Retry');
  ctx.orgAnswers.push(400);
  await ctx.send();
  addOrg(ctx,'Skipped');
  addOrg(ctx,'Rate limited');
  ctx.answers.push(429);
  const timers=t.mock.method(global,'setTimeout',fn=>fn());
  await ctx.send();
  assert.deepEqual(timers.mock.calls.map(call=>call.arguments[1]),[1000]);
  assert.equal(els.progress.value,2);
  assert.equal(els.progress.max,2);
  assert.deepEqual(ctx.posts,[original('Retry'),original('Rate limited')]);
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),[original('Retry'),original('Retry')]);
  assert.match(els.notice.textContent,/^1 submitted · 1 failed · 1 pending/);
});

test('paste and file duplicates scroll to the original and restart the three-second highlight',async t=>{
  const ctx=await ready(),{els}=ctx;
  t.mock.timers.enable({apis:['setTimeout']});
  ctx.add('First');
  const card=els.list.children[0];
  assert.equal(els.notice.textContent,'✓ Message added.');
  assert.equal(card.attributes['data-capture'],'added');
  t.mock.timers.tick(2000);
  ctx.add('Second');
  card.offsetTop=125;
  const text=source('First');
  for(const repeat of [
    ()=>ctx.add('First'),
    ()=>document.onpaste({clipboardData:{getData:()=>text},preventDefault(){}}),
    ()=>document.ondrop({preventDefault(){},dataTransfer:{files:[new File([text],'copy.eml')]}})
  ]){
    els.list.scrollTop=0;
    await repeat();
    assert.equal(els.list.scrollTop,125);
    assert.equal(els.notice.textContent,'✓ Already added.');
    assert.equal(els.notice.className,'duplicate');
    assert.equal(card.attributes['data-capture'],'duplicate');
    t.mock.timers.tick(1000);
    assert.equal(card.attributes['data-capture'],'duplicate');
  }
  t.mock.timers.tick(1999);
  assert.equal(card.attributes['data-capture'],'duplicate');
  t.mock.timers.tick(1);
  assert.equal(card.attributes['data-capture'],undefined);
  assert.equal(els.notice.textContent,'');
  counts(els,2,2,0,0);
});

test('imports summarize additions, duplicates and invalid files without exposing filenames',async()=>{
  const ctx=await ready(),{els}=ctx;
  const file=name=>new File([source(name)],name+'.eml');
  ctx.add('Existing');
  const existing=els.list.children[0];
  els.files.files=[file('One'),file('Two'),file('Three'),file('Existing')];
  await els.files.onchange();
  assert.equal(els.notice.textContent,'✓ 3 added · 1 duplicate skipped.');
  assert.equal(els.notice.className,'ok');
  assert.equal(existing.attributes['data-capture'],'duplicate');
  els.files.files=[file('One'),file('Two')];
  await els.files.onchange();
  assert.equal(els.notice.textContent,'✓ 2 duplicates skipped.');
  assert.equal(els.notice.className,'duplicate');
  els.files.files=[file('Four'),file('Two'),new File(['bad'],'private.eml'),new File(['bad'],'private.txt')];
  await els.files.onchange();
  assert.match(els.notice.textContent,/1 added · 1 duplicate skipped · 2 invalid/);
  assert.match(els.notice.textContent,/Full email source required/);
  assert.match(els.notice.textContent,/Choose a .eml/);
  assert.doesNotMatch(els.notice.textContent,/private/);
  assert.equal(els.notice.className,'error');
  counts(els,5,5,0,0);
  assert.equal(ctx.posts.length,0);
});

test('incomplete originals give the same banner across inputs and keep the paste draft',async()=>{
  const ctx=await ready(),{els}=ctx;
  const bad='incomplete private text';
  els.pasteToggle.onclick();
  els.paste.value=bad;
  for(const attempt of [
    ()=>els.add.onclick(),
    ()=>document.onpaste({clipboardData:{getData:()=>bad},preventDefault(){}}),
    ()=>ctx.capture({raw:bad}),
    ()=>document.ondrop({preventDefault(){},dataTransfer:{files:[new File([bad],'private.eml')]}})
  ]){
    els.notice.textContent='';
    await attempt();
    assert.equal(els.notice.textContent,'✗ Unable to add message. Full email source required.');
    assert.equal(els.notice.className,'error');
    assert.equal(els.paste.value,bad);
    assert.equal(els.pastePanel.hidden,false);
  }
  counts(els,0,0,0,0);
});

test('acquisition feedback keeps delivery warnings visible until the next submission',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('First');
  ctx.answers.push(429);
  await ctx.send();
  await ctx.capture({raw:source('First')});
  assert.equal(els.notice.textContent,'✓ Already added.');
  assert.match(els.deliveryWarning.textContent,/Rate limited/);
  await ctx.send();
  assert.equal(els.deliveryWarning.textContent,'');
  assert.equal(els.notice.textContent,'✓ Report submitted.');
});

test('multipart header indentation matches in either order without changing body or attachment data',async()=>{
  const raw=[
    'From: Example <sender@example.invalid>','Date: 1 Jan 2025','Subject: Parts',
    'Content-Type: multipart/mixed;', ' boundary="outer.demo"', '',
    '--outer.demo','Content-Type: multipart/related; boundary=inner', '',
    '--inner','Content-Type: text/plain', '', 'A  B', 'C\tD',
    '--inner','Content-Type: application/octet-stream;',
    '\tname="sample.dat"','Content-Disposition: attachment;',
    '\tfilename="sample.dat"','Content-Transfer-Encoding: base64', '',
    'QUJD','--inner--','--outer.demo--'
  ].join('\r\n');
  const copy=raw.replaceAll('\r\n','\n').replace('\n\tname=', '\n    name=').replace('\n\tfilename=', ' filename=');
  for(const captureFirst of [true,false]){
    const ctx=await ready(),{els}=ctx;
    const paste=()=>{els.paste.value=copy;els.add.onclick()};
    if(captureFirst){await ctx.capture({raw});paste()}
    else{paste();await ctx.capture({raw})}
    counts(els,1,1,0,0);
    assert.equal(els.notice.textContent,'✓ Already added.');
    await ctx.capture({raw:raw.replaceAll('\n\t','\n\u00a0').replace('\n boundary','\n\u00a0boundary')});
    counts(els,1,1,0,0);
    await ctx.send();
    assert.deepEqual(ctx.posts,[captureFirst?raw:copy]);
    for(const message of [raw.replace('A  B','A B'),raw.replace('C\tD','C D'),
      raw.replace('QUJD','QUJE'),raw.replace('sample.dat','another.dat')]){
      await ctx.capture({raw:message});
    }
    counts(els,5,4,1,0);
  }
});

test('acquisition banners expire with highlights without clearing a newer result or error',async t=>{
  const ctx=await ready(),{els}=ctx;
  t.mock.timers.enable({apis:['setTimeout']});
  ctx.add('First');
  const card=els.list.children[0];
  t.mock.timers.tick(2999);
  assert.equal(els.notice.textContent,'✓ Message added.');
  t.mock.timers.tick(1);
  assert.equal(card.attributes['data-capture'],undefined);
  assert.equal(els.notice.textContent,'');
  ctx.add('First');
  t.mock.timers.tick(3000);
  assert.equal(els.notice.textContent,'');
  ctx.add('First');
  t.mock.timers.tick(1000);
  els.paste.value='invalid';els.add.onclick();
  t.mock.timers.tick(3000);
  assert.match(els.notice.textContent,/Full email source required/);
  ctx.add('First');
  await ctx.send();
  t.mock.timers.tick(3000);
  assert.equal(els.notice.textContent,'✓ Report submitted.');
});

test('Capture and Paste recognize a nonbreaking space in a MIME part in either order',async()=>{
  const captured=[
    'From: Demo <demo@example.invalid>','Date: 1 Jan 2025','Subject: Space test',
    'Content-Type: multipart/mixed; boundary="demo"', '',
    '--demo','Content-Type: application/octet-stream','','x\u00a0y\u001ez','--demo--'
  ].join('\r\n');
  const pasted=captured.replaceAll('\r\n','\n').replace('\u00a0',' ');
  for(const captureFirst of [true,false]){
    const ctx=await ready(),{els}=ctx;
    const paste=()=>{els.paste.value=pasted;els.add.onclick()};
    if(captureFirst)await ctx.capture({raw:captured});
    else paste();
    const first=els.list.children[0];
    if(captureFirst)paste();
    else await ctx.capture({raw:captured});
    counts(els,1,1,0,0);
    assert.equal(els.list.children[0],first);
    assert.equal(els.notice.textContent,'✓ Already added.');
    assert.equal(first.attributes['data-capture'],'duplicate');
    await ctx.send();
    assert.deepEqual(ctx.posts,[captureFirst?captured:pasted]);
  }
});

test('space substitution never ignores a changed payload or folds two distinct files',async()=>{
  const ctx=await ready(),{els}=ctx;
  const raw=source('Spacing');
  const nbsp=raw.replace('Test message','Test\u00a0message');
  await ctx.capture({raw:nbsp});
  for(const body of ['Test  message','Test\tmessage','Testmessage','Test message!']){
    document.onpaste({clipboardData:{getData:()=>raw.replace('Test message',body)},preventDefault(){}});
  }
  counts(els,5,5,0,0);
  document.onpaste({clipboardData:{getData:()=>raw},preventDefault(){}});
  assert.equal(els.notice.textContent,'✓ Already added.');
  els.clear.onclick();els.clearConfirm.onclick();
  els.files.files=[new File([raw],'first.eml'),new File([nbsp],'second.eml')];
  await els.files.onchange();
  counts(els,2,2,0,0);
});
