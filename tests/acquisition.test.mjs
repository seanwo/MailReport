import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {visibleSource} from '../extension/core.mjs';
import {html,source,ready,badge,subject,counts,checkbox,original,addOrg,enableOrg,browser} from './helpers/window.mjs';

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
    assert.equal(els.notice.textContent,'✓ Already added.');
    await ctx.send();
    assert.deepEqual(ctx.posts,[raw]);
    els.files.files=[new File([variant],'different.eml')];
    await els.files.onchange();
    counts(els,2,1,1,0);
  }
});
