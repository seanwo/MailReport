import {capturePatterns,inspect} from '../extension/core.mjs';
import {visibleSource,webmailTarget} from '../extension/webmail.mjs';
import {messageMaxBytes} from '../extension/limits.mjs';
import test from './helpers/test.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {manifest,profile,launch,source,ready,badge,subject,removeButton,counts,checkbox,original,addOrg,enableOrg,browser} from './helpers/window.mjs';

function authorizedBrowser(ctx,tab){
  for(const origin of manifest.optional_host_permissions)ctx.state.grants.add(origin);
  return browser(ctx,tab);
}

test('capture failure never opens help and successful capture leaves explicit help choice intact',async()=>{
  const ctx=await ready(),{els}=ctx;
  assert.equal(els.help.hidden,true);
  await ctx.capture({headersOnly:true});
  assert.equal(els.help.hidden,true);
  assert.match(els.notice.textContent,/Only headers/);
  els.emptyGuide.click();
  await ctx.capture({raw:source('Captured')});
  assert.equal(els.help.hidden,false);
  counts(els,1,1,0,0);
});

test('paste box accepts one complete original per paste, closes and never submits',async()=>{
  const ctx=await ready(),{els}=ctx;
  assert.equal(els.add,undefined);
  els.pasteToggle.click();
  assert.equal(document.activeElement,els.paste);
  els.paste.value='existing text';
  ctx.paste('incomplete');
  counts(els,0,0,0,0);
  assert.equal(els.pastePanel.hidden,false);
  assert.equal(els.paste.value,'');
  assert.equal(document.activeElement,els.paste);
  assert.equal(els.pasteToggle.attributes['aria-expanded'],'true');
  assert.match(els.notice.textContent,/Complete original message source required/);
  for(const result of ['Message added.','Already added.']){
    ctx.paste(original('Retry'));
    counts(els,1,1,0,0);
    assert.equal(els.notice.textContent,result);
    assert.equal(els.paste.value,'');
    assert.equal(els.pastePanel.hidden,true);
    assert.equal(els.pasteToggle.attributes['aria-expanded'],'false');
    assert.equal(document.activeElement,els.pasteToggle);
  }
  ctx.paste('invalid');
  assert.equal(els.cancelPaste,undefined);
  els.paste.value='leftover text';
  els.pasteToggle.click();
  assert.equal(els.pasteToggle.attributes['aria-expanded'],'false');
  assert.equal(els.paste.value,'');
  assert.equal(els.pastePanel.hidden,true);
  assert.equal(document.activeElement,els.pasteToggle);
  assert.deepEqual(ctx.posts,[]);
  assert.deepEqual(ctx.orgPosts,[]);
  assert.deepEqual(ctx.permissions,[]);
});

test('settings, dialogs and other editable controls keep native paste',async()=>{
  const {els}=await ready();
  const nativePaste=target=>document.onpaste({target,
    clipboardData:{getData:()=>assert.fail('Read unrelated paste')},
    preventDefault:()=>assert.fail('Blocked native paste')});
  els.keyToggle.click();
  nativePaste(els.key);
  els.done.click();
  for(const field of ['input','textarea','[contenteditable]','dialog']){
    nativePaste({closest:selector=>selector.split(',').includes(field)});
  }
  counts(els,0,0,0,0);
});

test('paste, file picker and drag and drop retain distinct messages without submitting',async()=>{
  const ctx=await ready(),{els}=ctx;
  assert.equal(els.pastePanel.hidden,true);
  assert.equal(els.filePanel.hidden,true);
  els.pasteToggle.click();assert.equal(els.pastePanel.hidden,false);
  els.fileToggle.click();assert.equal(els.pastePanel.hidden,true);
  assert.equal(els.filePanel.hidden,false);
  els.files.files=[new File([source('One')],'one.eml'),new File([source('Two')],'two.eml')];
  await els.files.onchange();
  counts(els,2,2,0,0);
  assert.equal(els.filePanel.hidden,true);
  assert.equal(els.notice.textContent,'2 added.');
  assert.ok(els.list.children.every(card=>card.attributes['data-capture']==='added'));
  await document.ondrop({preventDefault(){},dataTransfer:{files:[new File([source('Three')],'three.eml')]}});
  assert.equal(els.notice.textContent,'Message added.');
  assert.equal(els.noticeIcon.attributes.href,'#statusCheck');
  assert.equal(els.list.children[0].attributes['data-capture'],'added');
  const event={clipboardData:{getData:()=>source('Four')},preventDefault(){},target:{closest:()=>true}};
  document.onpaste(event);counts(els,3,3,0,0);
  event.target.closest=()=>false;document.onpaste(event);
  counts(els,4,4,0,0);
  assert.equal(els.notice.textContent,'Message added.');
  assert.equal(els.list.children[0].attributes['data-capture'],'added');
  assert.equal(ctx.posts.length,0);
});

function loadWorker({runtime,windows,tabs}){
  let click;
  const file=new URL('../extension/worker.js',import.meta.url);
  const worker=fs.readFileSync(file,'utf8');
  vm.runInNewContext(worker,{URL,chrome:{
    action:{onClicked:{addListener:fn=>{click=fn}}},
    runtime:{getURL:path=>path,...runtime},windows,tabs
  }},{filename:file.href});
  return click;
}

test('toolbar recovers from a failed window lookup and a closed message listener',async()=>{
  let lookups=0;
  const messages=[];
  const click=loadWorker({
    runtime:{
      async getContexts(){
        if(++lookups===1)throw Error('Window closed');
        return [{documentUrl:'report.html',windowId:7,tabId:8}];
      },
      async sendMessage({capture}){
        messages.push(capture);
        if(messages.length===1)throw Error('Listener closed');
      }
    },
    windows:{async update(){}},tabs:{async update(){}}
  });
  for(const id of [1,2,3])click({id,url:'https://mail.google.com/'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(messages,[2,3]);
});

test('rapid toolbar clicks serialize creation, reuse the review window and pass only a tab ID',async()=>{
  const creation=Promise.withResolvers(),calls=[];
  const contexts=[{documentUrl:'other.html',windowId:1,tabId:2}];
  const click=loadWorker({
    runtime:{
      getContexts:async()=>{calls.push('lookup');return contexts},
      sendMessage:async message=>calls.push(['capture',{...message}])
    },
    windows:{
      create:async options=>{
        calls.push(['create',{...options}]);
        await creation.promise;
        contexts.push({documentUrl:options.url,windowId:7,tabId:8});
      },
      update:async(id,options)=>calls.push(['window',id,{...options}])
    },
    tabs:{update:async(id,options)=>calls.push(['tab',id,{...options}])}
  });
  click({id:41,get url(){throw Error('Do not inspect the address before consent')}});
  click({id:42,url:'https://outlook.live.com/mail/'});
  click({id:43,url:'https://example.invalid/'});
  await new Promise(resolve=>setImmediate(resolve));
  const launch=['lookup',['create',{url:'report.html#41',type:'popup',width:520,height:775,focused:true}]];
  assert.deepEqual(calls,launch);
  creation.resolve();
  await new Promise(resolve=>setImmediate(resolve));
  const reuse=capture=>['lookup',['window',7,{focused:true}],['tab',8,{active:true}],['capture',{capture}]];
  assert.deepEqual(calls,[...launch,...reuse(42),...reuse(43)]);
});

test('toolbar, Capture and injected source reader agree on supported webmail origins',async()=>{
  const ctx=await ready();
  const launches=[];
  const click=loadWorker({
    runtime:{getContexts:async()=>[]},
    windows:{create:async win=>launches.push(win.url)}
  });
  const supported=['https://mail.google.com','https://outlook.live.com',
    'https://outlook.office.com','https://outlook.office365.com','https://mail.yahoo.com'];
  const raw=source('Example');
  const beforeCapture=authorizedBrowser(ctx,{id:23,url:'https://outlook.live.com/mail/0/'});
  ctx.els.keyToggle.click();
  ctx.els.done.click();
  assert.deepEqual(beforeCapture,[]);
  document.getSelection=()=>raw;
  for(const origin of [...supported,'http://mail.yahoo.com','https://mail.yahoo.com.invalid','http://mail.google.com','https://outlook.live.com.invalid','https://mail.proton.me','https://www.icloud.com','https://icloud.com','https://example.invalid']){
    const allowed=supported.includes(origin);
    const tab={id:23,url:origin+'/'};
    click(tab);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(launches.pop(),'report.html#23',origin);
    const calls=authorizedBrowser(ctx,tab);
    ctx.listener({capture:23},{id:chrome.runtime.id});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(calls,allowed?[23]:[],origin);
    await ctx.els.capture.click();
    assert.deepEqual(calls,allowed?[23,23]:[],origin);
    location.origin=origin;
    assert.deepEqual(visibleSource(webmailTarget(origin),messageMaxBytes,capturePatterns),allowed?{raw}:{},origin);
  }
  assert.deepEqual(ctx.permissions,[]);
  assert.deepEqual(ctx.posts,[]);
  counts(ctx.els,1,1,0,0);
});

test('overlapping toolbar captures keep both originals and stay busy until both finish',async()=>{
  const ctx=await ready(),{els}=ctx;
  const pending=new Map();
  chrome.scripting={executeScript:({target})=>new Promise(resolve=>pending.set(target.tabId,resolve))};
  for(const id of [41,42])ctx.listener({capture:id},{id:chrome.runtime.id});
  await new Promise(resolve=>setImmediate(resolve));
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
  const calls=authorizedBrowser(ctx,{id:23,url:'https://mail.google.com/mail/u/0/?view=om'});
  const started=els.capture.click();
  assert.equal(els.capture.disabled,true);
  assert.equal(els.captureLabel.textContent,'Detecting…');
  // Also exercise the handler's own guard against an already queued click.
  els.capture.onclick();
  await started;
  assert.deepEqual(calls,[23]);
  assert.equal(els.capture.disabled,false);
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.equal(els.notice.textContent,'Message added.');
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
  assert.equal(els.notice.textContent,'Already added.');
  assert.equal(els.notice.className,'duplicate');
  assert.equal(first.attributes['data-capture'],'duplicate');
  assert.equal(badge(first),'Spamhaus · Submitted');
  assert.deepEqual(ctx.permissions,[]);
  assert.deepEqual(ctx.posts,[original('From browser')]);
});

for(const url of ['https://mail.google.com/mail/u/0/?view=om','https://outlook.live.com/mail/0/','https://mail.yahoo.com/']){
  test('successive Capture clicks read the current message and active tab on '+new URL(url).hostname,async()=>{
    const ctx=await ready(),{els}=ctx;
    authorizedBrowser(ctx,{id:23,url});
    const calls=[];
    let raw;
    chrome.scripting.executeScript=async({target})=>{
      calls.push(target.tabId);
      return [{result:{raw}}];
    };
    async function capture(name){
      raw=original(name);
      await els.capture.click();
      assert.equal(els.capture.disabled,false);
      assert.equal(els.captureLabel.textContent,'Capture');
      assert.equal(subject(els.list.children[0]),name);
    }
    await capture('First');
    await capture('Second');
    chrome.tabs.query=async()=>[{id:24,url}];
    await capture('Third');
    await capture('Third');
    assert.equal(els.notice.textContent,'Already added.');
    assert.deepEqual(calls,[23,23,24,24]);
    counts(els,3,3,0,0);
    assert.deepEqual(ctx.posts,[]);
  });
}

test('toolbar opens quietly without a source and leaves existing feedback intact on reuse',async()=>{
  const state=profile(),tabs=[];
  chrome.scripting={executeScript:async({target})=>{
    tabs.push(target.tabId);
    return [{result:{}}];
  }};
  const ctx=await launch(state,undefined,'#42'),{els}=ctx;
  assert.deepEqual(tabs,[42]);
  assert.equal(els.capture.disabled,false);
  assert.equal(els.notice.textContent||'','');
  assert.equal(els.review.hidden,false);
  ctx.add('Pasted');
  await ctx.capture({});
  assert.equal(els.notice.textContent,'Message added.');
  assert.equal(els.notice.className,'ok');
  counts(els,1,1,0,0);
  assert.deepEqual(ctx.posts,[]);
});

test('Capture hints last three seconds and single source errors last five',async t=>{
  const ctx=await ready(),{els}=ctx;
  t.mock.timers.enable({apis:['setTimeout']});
  authorizedBrowser(ctx,{id:23,url:'https://outlook.live.com/'});
  chrome.scripting.executeScript=async()=>[{result:{}}];
  await els.capture.click();
  assert.equal(els.notice.className,'hint');
  assert.equal(els.noticeIcon.attributes.href,'#information');
  assert.equal(els.notice.textContent,'No source found. Open the original message source in webmail and try again.');
  t.mock.timers.tick(2999);
  assert.match(els.notice.textContent,/No source found/);
  t.mock.timers.tick(1);
  assert.equal(els.notice.textContent,'');
  for(const attempt of [
    ()=>ctx.capture({headersOnly:true}),
    ()=>ctx.capture({large:true}),
    ()=>ctx.paste('x'.repeat(150001)),
    ()=>document.ondrop({preventDefault(){},dataTransfer:{files:[new File(['bad'],'wrong.txt')]}})
  ]){
    await attempt();
    t.mock.timers.tick(4999);
    assert.equal(els.notice.className,'error');
    assert.ok(els.notice.textContent);
    t.mock.timers.tick(1);
    assert.equal(els.notice.textContent,'');
  }
});

test('masked, unsupported and discarded tabs replace stale notices without reading the page',async()=>{
  for(const tab of [{id:23},{id:23,url:'https://mail.google.com.example.invalid/mail/'},
    {id:23,url:'https://mail.google.com/',discarded:true},undefined]){
    const ctx=await ready(),{els}=ctx;
    const calls=browser(ctx,tab);
    ctx.paste('invalid');
    assert.match(els.notice.textContent,/Complete original message source required/);
    await els.capture.click();
    assert.deepEqual(calls,[]);
    assert.equal(els.capture.disabled,false);
    assert.equal(els.captureLabel.textContent,'Capture');
    if(tab&&!tab.url)assert.equal(els.accessTip.hidden,false);
    else{
      assert.match(els.notice.textContent,/No source found.*site access/);
      assert.equal(els.notice.className,'hint');
    }
    counts(els,0,0,0,0);
    assert.deepEqual(ctx.permissions,[]);
    ctx.listener({capture:23},{id:chrome.runtime.id});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(calls,[]);
    chrome.tabs.get=async id=>({id,url:'https://mail.google.com/'});
    await ctx.capture({raw:original('Toolbar')});
    counts(els,1,1,0,0);
  }
});

test('capture errors stay local, re-enable the button and never display browser internals',async()=>{
  const ctx=await ready(),{els}=ctx;
  authorizedBrowser(ctx,{id:12,url:'https://mail.google.com/'});
  chrome.scripting.executeScript=async()=>{throw Error('sensitive browser details')};
  await els.capture.click();
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.match(els.notice.textContent,/Capture failed/);
  assert.doesNotMatch(els.notice.textContent,/sensitive/);
  assert.equal(els.capture.disabled,false);
  await ctx.capture({large:true});
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.equal(els.notice.textContent,'Message exceeds the 150 KB limit.');
  await ctx.capture({headersOnly:true});
  assert.match(els.notice.textContent,/Only headers/);
  counts(els,0,0,0,0);
});

test('Paste source then Capture recognizes different line endings and keeps the pasted original',async()=>{
  const ctx=await ready(),{els}=ctx;
  const pasted=original('From browser').replaceAll('\r\n','\n')+'\n';
  ctx.paste(pasted);
  const card=els.list.children[0];
  authorizedBrowser(ctx,{id:23,url:'https://mail.google.com/mail/u/0/?view=om'});
  await els.capture.click();
  counts(els,1,1,0,0);
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.equal(els.notice.textContent,'Already added.');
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
  ctx.paste(copy);
  els.files.files=[new File([copy+'\n'],'same.eml')];
  await els.files.onchange();
  counts(els,1,1,0,0);
  await ctx.send();
  assert.deepEqual(ctx.posts,[raw]);
  removeButton(els.list.children[0]).click();
  await ctx.capture({raw:copy});
  counts(els,1,1,0,0);
  assert.equal(els.captureLabel.textContent,'Capture');
  assert.equal(els.notice.textContent,'Message added.');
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

test('paste and file duplicates scroll to the original and restart the three-second highlight',async t=>{
  const ctx=await ready(),{els}=ctx;
  t.mock.timers.enable({apis:['setTimeout']});
  ctx.add('First');
  const card=els.list.children[0];
  assert.equal(els.notice.textContent,'Message added.');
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
    assert.equal(els.notice.textContent,'Already added.');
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

test('imports summarize additions, duplicates and invalid files without exposing filenames',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const ctx=await ready(),{els}=ctx;
  const file=name=>new File([source(name)],name+'.eml');
  ctx.add('Existing');
  const existing=els.list.children[0];
  els.files.files=[file('One'),file('Two'),file('Three'),file('Existing')];
  await els.files.onchange();
  assert.equal(els.notice.textContent,'3 added · 1 duplicate skipped.');
  assert.equal(els.notice.className,'ok');
  assert.equal(existing.attributes['data-capture'],'duplicate');
  els.files.files=[file('One'),file('Two')];
  await els.files.onchange();
  assert.equal(els.notice.textContent,'2 duplicates skipped.');
  assert.equal(els.notice.className,'duplicate');
  els.files.files=[file('Four'),file('Two'),new File(['bad'],'private.eml'),new File(['bad'],'private.txt')];
  await els.files.onchange();
  t.mock.timers.tick(30000);
  assert.match(els.notice.textContent,/1 added · 1 duplicate skipped · 2 invalid/);
  assert.match(els.notice.textContent,/Complete original message source required/);
  assert.match(els.notice.textContent,/Select an \.eml file\./);
  assert.doesNotMatch(els.notice.textContent,/private/);
  assert.equal(els.notice.className,'error');
  assert.equal(els.dismissNotice.hidden,true);
  assert.equal(els.dismissImport.hidden,false);
  els.dismissImport.click();
  assert.equal(els.dismissImport.hidden,true);
  assert.equal(els.notice.textContent,'');
  counts(els,5,5,0,0);
  assert.equal(ctx.posts.length,0);
});

test('incomplete originals give the same banner across inputs and leave the paste box empty',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const ctx=await ready(),{els}=ctx;
  const bad='incomplete private text';
  for(const attempt of [
    ()=>ctx.paste(bad),
    ()=>document.onpaste({clipboardData:{getData:()=>bad},preventDefault(){}}),
    ()=>ctx.capture({raw:bad}),
    ()=>document.ondrop({preventDefault(){},dataTransfer:{files:[new File([bad],'private.eml')]}})
  ]){
    els.notice.textContent='';
    await attempt();
    t.mock.timers.tick(2999);
    assert.equal(els.notice.className,'error');
    assert.equal(els.notice.textContent,'Complete original message source required.');
    t.mock.timers.tick(1);
    assert.equal(els.notice.textContent,'');
    assert.equal(document.activeElement,els.paste);
    assert.equal(els.paste.value,'');
    assert.equal(els.pastePanel.hidden,false);
  }
  counts(els,0,0,0,0);
});

test('dismissing a file error returns keyboard focus to the open file picker control',async()=>{
  const {els}=await ready();
  els.fileToggle.click();
  els.files.files=[new File(['invalid'],'invalid.eml')];
  await els.files.onchange();
  assert.equal(els.filePanel.hidden,false);
  assert.equal(els.dismissNotice.hidden,false);
  els.dismissNotice.focus();
  els.dismissNotice.click();
  assert.equal(document.activeElement,els.choose);
  assert.equal(els.notice.textContent,'');
});

test('dismissing a timed error keeps paste ready and leaves the next banner on its own timer',async t=>{
  const ctx=await ready(),{els}=ctx;
  t.mock.timers.enable({apis:['setTimeout']});
  assert.equal(els.dismissNotice.hidden,true);
  ctx.paste('incomplete');
  assert.equal(els.dismissNotice.hidden,false);
  assert.equal(els.noticeIcon.attributes.href,'#statusAlert');
  assert.equal(els.notice.textContent,'Complete original message source required.');
  t.mock.timers.tick(1000);
  els.dismissNotice.focus();
  els.dismissNotice.click();
  assert.equal(els.notice.textContent,'');
  assert.equal(els.notice.className,'');
  assert.equal(els.noticeIcon.attributes.href,'#information');
  assert.equal(els.dismissNotice.hidden,true);
  assert.equal(document.activeElement,els.paste);
  ctx.add('Retry');
  t.mock.timers.tick(2999);
  assert.equal(els.notice.textContent,'Message added.');
  assert.equal(els.dismissNotice.hidden,false);
  t.mock.timers.tick(1);
  assert.equal(els.dismissNotice.hidden,true);
  counts(els,1,1,0,0);
});

test('acquisition feedback keeps delivery warnings visible until the next submission',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const ctx=await ready(),{els}=ctx;
  ctx.add('First');
  ctx.answers.push(429);
  await ctx.send();
  assert.equal(els.dismissNotice.hidden,true);
  await ctx.capture({raw:source('First')});
  assert.equal(els.notice.textContent,'Already added.');
  assert.equal(els.noticeIcon.attributes.href,'#information');
  assert.equal(els.dismissNotice.hidden,false);
  els.dismissNotice.click();
  assert.equal(els.notice.textContent,'');
  t.mock.timers.tick(30000);
  assert.equal(els.notice.textContent,'');
  assert.match(els.deliveryWarning.textContent,/Rate limited/);
  await ctx.send();
  assert.equal(els.deliveryWarning.textContent,'');
  assert.equal(els.notice.textContent,'All reports submitted.');
  assert.equal(els.dismissNotice.hidden,false);
  els.dismissNotice.click();
  assert.equal(els.notice.textContent,'');
  counts(els,1,0,1,0);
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
    const paste=()=>{ctx.paste(copy)};
    if(captureFirst){await ctx.capture({raw});paste()}
    else{paste();await ctx.capture({raw})}
    counts(els,1,1,0,0);
    assert.equal(els.notice.textContent,'Already added.');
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
  assert.equal(els.notice.textContent,'Message added.');
  t.mock.timers.tick(1);
  assert.equal(card.attributes['data-capture'],undefined);
  assert.equal(els.notice.textContent,'');
  ctx.add('First');
  t.mock.timers.tick(1000);
  ctx.paste('invalid');
  t.mock.timers.tick(2500);
  assert.match(els.notice.textContent,/Complete original message source required/);
  ctx.paste('x'.repeat(150001));
  t.mock.timers.tick(3000);
  assert.equal(els.notice.textContent,'Message exceeds the 150 KB limit.');
  ctx.add('First');
  await ctx.send();
  t.mock.timers.tick(3000);
  assert.equal(els.notice.textContent,'All reports submitted.');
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
    const paste=()=>{ctx.paste(pasted)};
    if(captureFirst)await ctx.capture({raw:captured});
    else paste();
    const first=els.list.children[0];
    if(captureFirst)paste();
    else await ctx.capture({raw:captured});
    counts(els,1,1,0,0);
    assert.equal(els.list.children[0],first);
    assert.equal(els.notice.textContent,'Already added.');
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
  assert.equal(els.notice.textContent,'Already added.');
  els.clear.click();els.clearConfirm.click();
  els.files.files=[new File([raw],'first.eml'),new File([nbsp],'second.eml')];
  await els.files.onchange();
  counts(els,2,2,0,0);
});

test('file-first duplicates remember matching Capture and Paste paths in either order',async()=>{
  for(const captureFirst of [true,false]){
    const ctx=await ready(),{els}=ctx;
    const raw=source('Mixed inputs'),variant=raw.replace('Test message','Test\u00a0message');
    els.files.files=[new File([raw],'original.eml')];
    await els.files.onchange();
    const card=els.list.children[0];
    const paste=text=>document.onpaste({clipboardData:{getData:()=>text},preventDefault(){}});
    if(captureFirst){await ctx.capture({raw});paste(variant)}
    else{paste(raw);await ctx.capture({raw:variant})}
    counts(els,1,1,0,0);
    assert.equal(els.list.children[0],card);
    assert.equal(els.notice.textContent,'Already added.');
    await ctx.send();
    assert.deepEqual(ctx.posts,[raw]);
    els.files.files=[new File([variant],'different.eml')];
    await els.files.onchange();
    counts(els,2,1,1,0);
  }
});

test('overlapping picker and drop imports block clearing and submission until both finish',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Existing');
  const picker=Promise.withResolvers(),drop=Promise.withResolvers();
  const pendingFile=read=>({name:'synthetic.eml',size:100,arrayBuffer:()=>read.promise});
  els.files.files=[pendingFile(picker)];
  const first=els.files.onchange();
  const second=document.ondrop({preventDefault(){},dataTransfer:{files:[pendingFile(drop)]}});
  assert.equal(els.clear.disabled,true);
  assert.equal(els.send.disabled,true);
  drop.resolve(new TextEncoder().encode(source('Dropped')).buffer);
  await second;
  counts(els,2,2,0,0);
  assert.equal(els.clear.disabled,true);
  assert.equal(els.send.disabled,true);
  picker.resolve(new TextEncoder().encode(source('Picked')).buffer);
  await first;
  counts(els,3,3,0,0);
  assert.equal(els.clear.disabled,false);
  assert.equal(els.send.disabled,false);
  assert.deepEqual(ctx.posts,[]);
});

test('file picker and drag indicators stay local to Review',async t=>{
  const {els}=await launch();
  const choose=t.mock.method(els.files,'click',()=>{});
  els.choose.click();
  assert.equal(choose.mock.callCount(),1);
  const drop=t.mock.method(els.drop.classList,'toggle');
  const toggle=t.mock.method(els.fileToggle.classList,'toggle');
  document.ondragover({preventDefault(){}});
  document.ondragleave();
  els.keyToggle.click();
  document.ondragover({preventDefault(){}});
  await document.ondrop({preventDefault(){},dataTransfer:{files:[new File([source('Skipped')],'test.eml')]}});
  for(const indicator of [drop,toggle]){
    assert.deepEqual(indicator.mock.calls.map(call=>call.arguments),[
      ['over',true],['over',false],['over',false],['over',false]
    ]);
  }
  counts(els,0,0,0,0);
});

test('webmail headings and file size guidance match the supported providers and byte limit',async()=>{
  const {els}=await ready();
  assert.equal(els.yahooName.textContent,'Yahoo Mail');
  assert.equal(els.protonName.textContent,'Proton Mail');
  assert.equal(els.gmailName.textContent,'Gmail');
  assert.equal(els.outlookName.textContent,'Outlook.com (Hotmail)');
  assert.equal(els.fileLimit.textContent,'150 KB');
  assert.equal(els.importLimit.textContent,'150 KB');
});

test('isolated capture rechecks the exact tab origin and limit before reading a selection',async()=>{
  const ctx=await ready();
  const origin='https://outlook.live.com';
  authorizedBrowser(ctx,{id:23,url:origin+'/mail/0/'});
  let script;
  chrome.scripting.executeScript=async options=>{script=options;return [{result:{}}]};
  await ctx.els.capture.click();
  const [target,limit,patterns]=JSON.parse(JSON.stringify(script.args));
  assert.deepEqual(target,{id:'outlook',origin});
  assert.equal(limit,150000);
  let reads=0;
  const raw=source('Example');
  const location={origin:'https://mail.google.com'};
  const document={getSelection:()=>{reads++;return raw}};
  const read=vm.runInNewContext('('+script.func.toString()+')',{location,document,TextEncoder});
  for(const next of ['https://example.invalid','https://outlook.office.com','https://mail.google.com']){
    location.origin=next;
    assert.deepEqual({...read(target,limit,patterns)},{});
  }
  location.origin=origin;
  assert.deepEqual({...read(target,undefined,patterns)},{});
  assert.deepEqual({...read(target,limit)},{});
  assert.deepEqual({...read({id:'unknown',origin},limit,patterns)},{});
  assert.equal(reads,0);
  assert.equal(read(target,10,patterns).large,true);
  assert.equal(read(target,limit,patterns).raw,raw);
});

test('incomplete selected text gives guidance without adding another message',async()=>{
  const ctx=await ready();
  await ctx.capture({incomplete:true});
  counts(ctx.els,0,0,0,0);
  assert.match(ctx.els.notice.textContent,/selection/i);
  assert.deepEqual(ctx.posts,[]);
});

test('MIME header spacing matches without merging quoted filenames or payloads',async()=>{
  const ctx=await ready();
  const raw=['From: a@example.invalid','Date: today','Content-Type: multipart/mixed; boundary=b','',
    '--b','Content-Disposition: attachment; filename="a  b.txt"','','body  text','--b--'].join('\r\n');
  await ctx.capture({raw});
  for(const space of ['  ','\t','\r\n   '])ctx.paste(raw.replace('; filename',';'+space+'filename'));
  counts(ctx.els,1,1,0,0);
  await ctx.send();
  assert.deepEqual(ctx.posts,[raw]);
  ctx.paste(raw.replace('a  b.txt','a b.txt'));
  ctx.paste(raw.replace('body  text','body text'));
  counts(ctx.els,3,2,1,0);
});

test('isolated Capture and queue validation agree on complete originals',async()=>{
  const ctx=await ready();
  const origin='https://mail.google.com';
  authorizedBrowser(ctx,{id:23,url:origin+'/'});
  let script;
  chrome.scripting.executeScript=async options=>{script=options;return [{result:{}}]};
  await ctx.els.capture.click();
  const args=JSON.parse(JSON.stringify(script.args));
  let selection;
  const document={getSelection:()=>selection,querySelectorAll:()=>assert.fail('unexpected fallback')};
  const read=vm.runInNewContext('('+script.func.toString()+')',{location:{origin},document,TextEncoder});
  for(const field of ['Received','Date','Message-ID','Return-Path']){
    for(const newline of ['\n','\r\n']){
      const text=['From:',' sender@example.invalid',field+':','\tvalue','','Body'].join(newline);
      selection=text;
      assert.equal(read(...args).raw,text);
      assert.equal(inspect(text).raw,text);
      for(const invalid of [text.replace('value',' '),text.replace('sender@example.invalid',''),
        text.replace('Body',' '),text.replace('Body','a\0b'),text.replace('From:','bad start')]){
        selection=invalid;
        assert.equal(read(...args).raw,undefined);
        assert.throws(()=>inspect(invalid),/Complete original/);
      }
    }
  }
});

test('Yahoo raw source works from toolbar and Capture, and matches a pasted copy in either order',async()=>{
  const origin='https://mail.yahoo.com';
  for(const pasteFirst of [false,true]){
    const ctx=await ready();
    const raw=original('Yahoo example');
    authorizedBrowser(ctx,{id:45,url:origin+'/raw'});
    const body={getClientRects:()=>[1],textContent:raw};
    const document={contentType:'text/plain',body};
    chrome.scripting.executeScript=async({target,func,args})=>{
      assert.equal(target.tabId,45);
      const reader=vm.runInNewContext('('+func.toString()+')',{location:{origin},document,TextEncoder});
      return [{result:reader(...args)}];
    };
    const paste=()=>ctx.paste(raw.replace(/\r\n/g,'\n'));
    if(pasteFirst)paste();
    ctx.listener({capture:45},{id:chrome.runtime.id});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(ctx.els.notice.textContent,pasteFirst?'Already added.':'Message added.');
    if(!pasteFirst)paste();
    await ctx.els.capture.click();
    assert.equal(ctx.els.notice.textContent,'Already added.');
    counts(ctx.els,1,1,0,0);
    assert.deepEqual(ctx.posts,[]);
  }
});

test('provider approval resumes Capture once on the same tab and uses the grant on later tabs',async()=>{
  const ctx=await ready(),{els}=ctx;
  const tab={id:28};
  const calls=browser(ctx,tab);
  await els.capture.click();
  assert.deepEqual(els.accessButtons.children.map(b=>b.textContent),['Gmail','Outlook.com (Hotmail)','Yahoo Mail']);
  assert.equal(els.accessTip.hidden,false);
  assert.deepEqual(ctx.permissions,[]);
  assert.deepEqual(calls,[]);
  const request=chrome.permissions.request;
  chrome.permissions.request=access=>{
    tab.url='https://mail.yahoo.com/raw';
    return request(access);
  };
  await els.accessButtons.children[2].click();
  assert.equal(els.infoPanel.hidden,true);
  assert.equal(els.yahooAccess.checked,true);
  assert.deepEqual(ctx.permissions,[{origins:['https://mail.yahoo.com/*']}]);
  assert.deepEqual(calls,[28]);
  tab.id=29;
  await els.capture.click();
  assert.deepEqual(calls,[28,29]);
  assert.equal(ctx.permissions.length,1);
  counts(els,1,1,0,0);
  assert.deepEqual(ctx.posts,[]);
});

test('permission denial, errors, changed tab, or wrong provider never read a page',async()=>{
  for(const mode of ['deny','error','changed','wrong']){
    const ctx=await ready(),{els}=ctx;
    const tab={id:19};
    const calls=browser(ctx,tab);
    await els.capture.click();
    chrome.permissions.request=async()=>{
      if(mode==='error')throw Error('sensitive details');
      if(mode==='deny')return false;
      if(mode==='changed')tab.id++;
      tab.url=mode==='wrong'?'https://mail.yahoo.com/':'https://mail.google.com/';
      return true;
    };
    await els.accessButtons.children[0].click();
    assert.deepEqual(calls,[]);
    assert.equal(els.infoPanel.hidden,true);
    assert.match(els.notice.textContent,/Access not granted|Could not change access|selected provider/);
    assert.doesNotMatch(els.notice.textContent,/sensitive/);
    assert.deepEqual(ctx.posts,[]);
  }
});

test('toolbar never opens the provider chooser and Escape dismisses it without a request',async()=>{
  const ctx=await ready(),{els}=ctx;
  const tab={id:19};
  const calls=browser(ctx,tab);
  ctx.listener({capture:19},{id:chrome.runtime.id});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(els.infoPanel.hidden,true);
  await els.capture.click();
  document.onkeydown({key:'Escape'});
  assert.equal(document.activeElement,els.capture);
  assert.equal(els.infoPanel.hidden,true);
  await els.capture.click();
  assert.equal(els.accessTip.hidden,false);
  tab.url='https://mail.google.com/mail/?view=om';
  ctx.listener({capture:19},{id:chrome.runtime.id});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[19]);
  assert.equal(els.infoPanel.hidden,true);
  assert.deepEqual(ctx.permissions,[]);
  assert.equal(els.gmailAccess.checked,false);
});

test('Capture requires ongoing access even on the same tab after a toolbar capture',async()=>{
  const ctx=await ready(),{els}=ctx;
  const calls=browser(ctx,{id:23,url:'https://mail.google.com/mail/?view=om'});
  ctx.listener({capture:23},{id:chrome.runtime.id});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[23]);
  await els.capture.click();
  assert.equal(els.accessTip.hidden,false);
  assert.deepEqual(calls,[23]);
  assert.deepEqual(ctx.permissions,[]);
  await els.accessButtons.children[0].click();
  assert.deepEqual(calls,[23,23]);
  assert.equal(els.notice.textContent,'Already added.');
  els.gmailAccess.checked=false;
  await els.gmailAccess.onchange();
  await els.capture.click();
  assert.equal(els.accessTip.hidden,false);
  assert.deepEqual(calls,[23,23]);
  counts(els,1,1,0,0);
});

test('a partial Outlook grant or another provider grant cannot authorize Capture',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.state.grants.add('https://outlook.live.com/*');
  ctx.state.grants.add('https://mail.yahoo.com/*');
  const calls=browser(ctx,{id:42,url:'https://outlook.live.com/mail/'});
  await els.capture.click();
  assert.equal(els.accessTip.hidden,false);
  assert.deepEqual(calls,[]);
  assert.deepEqual(ctx.permissions,[]);
});
