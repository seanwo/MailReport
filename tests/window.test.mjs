import {setupStorage} from './helpers/storage-mock.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../extension/report.html',import.meta.url),'utf8');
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
  close(value){this.returnValue=value;this.open=false;this.onclose()}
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
async function launch(state=profile()){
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
  chrome.runtime.onMessage.addListener=fn=>{ctx.listener=fn};
  global.fetch=async(url,opts)=>{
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
  assert.ok(html.includes('Independent extension · Close this window to clear the queue.'));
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
  counts(els,0,0,0,0);assert.equal(els.ok.checked,true);
});

test('failed batch stops, retains error, counts retries, and does not resend successes',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Already done');await ctx.send();
  ctx.add('Older');ctx.add('Newest');
  ctx.answers.push(400);
  await ctx.send();
  counts(els,3,1,1,1);
  assert.equal(badge(els.list.children[0]),'Spamhaus · Failed');
  assert.match(els.notice.textContent,/HTTP 400/);
  assert.equal(els.send.textContent,'Send 2 reports to Spamhaus');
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
