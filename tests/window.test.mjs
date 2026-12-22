import test from 'node:test';
import assert from 'node:assert/strict';
import {html,manifest,source,profile,launch,ready,find,badge,subject,counts,checkbox,original} from './helpers/window.mjs';

test('toolbar, window, and About use the same SpamBeacon identity',()=>{
  assert.equal(manifest.name,'SpamBeacon');
  assert.equal(manifest.action.default_title,manifest.name+' — Open or capture a message');
  assert.ok(html.includes(`<title>${manifest.name}</title>`));
  assert.ok(html.includes(`<strong>${manifest.name}</strong><small>Spam &amp; Abuse Reporting</small>`));
  assert.ok(html.includes(`<h2 id="aboutTitle">${manifest.name}</h2>`));
});

test('dashboard stays in the header and both guides follow the acquisition order',()=>{
  const dashboard=html.match(/<header>[\s\S]*?<a id="dashboard"[^>]*>/)[0];
  assert.match(dashboard,/href="https:\/\/submit.spamhaus.org\/dashboard\/"/);
  const help=html.split('id="help"')[1].split('</section>')[0];
  assert.equal((help.match(/<ol>/g)||[]).length,2);
  for(const part of help.split('<ol>').slice(1))assert.match(part,/Capture[\s\S]*Paste source[\s\S]*Import \.eml/);
});

test('empty queue offers Review Settings until the Spamhaus key and terms are ready',async()=>{
  const ctx=await launch(),{els}=ctx;
  function reviewSettings(target){
    assert.equal(els.send.textContent,'Review Settings');
    assert.equal(els.send.disabled,false);
    els.send.onclick();
    assert.equal(els.settings.hidden,false);
    assert.equal(document.activeElement,target);
  }
  reviewSettings(els.key);
  assert.equal(ctx.checks,0);
  await ctx.save();
  els.done.onclick();
  reviewSettings(els.ok);
  await ctx.accept();
  els.done.onclick();
  assert.equal(els.send.textContent,'Submit Reports');
  assert.equal(els.send.disabled,true);
  els.keyToggle.onclick();
  await els.forget.onclick();
  els.done.onclick();
  reviewSettings(els.key);
  assert.equal(ctx.checks,1);
  assert.deepEqual(ctx.posts,[]);
  assert.deepEqual(ctx.orgPosts,[]);
});

test('opening without keys shows Review and keeps the first toolbar capture visible',async()=>{
  const state=profile();
  const first=await launch(state);
  assert.equal(first.els.review.hidden,false);
  assert.equal(first.els.settings.hidden,true);
  assert.equal(first.els.send.textContent,'Review Settings');
  assert.equal(first.els.send.disabled,false);
  counts(first.els,0,0,0,0);
  chrome.scripting={executeScript:async()=>[{result:{raw:original('First capture')}}]};
  const ctx=await launch(state,undefined,'#42'),{els}=ctx;
  assert.equal(els.review.hidden,false);
  assert.equal(els.settings.hidden,true);
  assert.equal(els.send.disabled,false);
  assert.equal(els.notice.textContent,'Message added.');
  counts(els,1,1,0,0);
  assert.equal(ctx.checks,0);
  assert.deepEqual(ctx.posts,[]);
  assert.deepEqual(ctx.orgPosts,[]);
  assert.equal(els.send.textContent,'Review Settings');
  els.send.onclick();
  assert.equal(els.settings.hidden,false);
  assert.equal(document.activeElement,els.key);
  await ctx.save();
  els.done.onclick();
  assert.equal(els.send.disabled,false);
  assert.equal(els.send.textContent,'Review Settings');
  counts(els,1,1,0,0);
  els.keyToggle.onclick();
  await els.forget.onclick();
  els.done.onclick();
  assert.equal(els.send.disabled,false);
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
  ctx.paste(original);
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
  assert.equal(state.textContent,'Form ready for review');
  assert.equal(badge(card),'Spamhaus · Pending');
  counts(els,1,1,0,0);
  assert.equal(ctx.posts.length,0);
  els.keyToggle.onclick();await ctx.save();await ctx.accept();els.done.onclick();
  await ctx.send();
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
  ctx.paste(source()+'A'.repeat(50000));
  const [controls,status]=els.list.children[0].children.at(-1).children;
  const button=controls.children[0];
  assert.equal(button.disabled,true);
  assert.equal(status.textContent,'Message exceeds SpamCop’s size limit');
  assert.equal(els.send.disabled,false);
  await ctx.send();
  assert.equal(ctx.posts[0],source()+'A'.repeat(50000));
});

test('clear confirmation protects a message captured after opening the dialog',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('First');
  els.clear.onclick();
  await ctx.capture({raw:original('Second')});
  els.clearConfirm.onclick();
  assert.equal(els.noticeIcon.attributes.href,'#statusAlert');
  assert.match(els.notice.textContent,/Queue changed/);
  counts(els,2,2,0,0);
});

test('footer and About show the installed version even for unpublished builds',async()=>{
  const installed={...manifest,version:'9.8.7.6',author:'Test Author'};
  const {els}=await launch(profile(),installed);
  assert.equal(els.footerVersion.textContent,'v'+installed.version);
  assert.equal(els.aboutVersion.textContent,'v'+installed.version);
  assert.equal(els.copyrightName.textContent,installed.author);
  assert.equal(manifest.author,'Sean Wohlgemuth');
  const footer=html.match(/<footer>[\s\S]*?<\/footer>/)[0];
  assert.ok(footer.includes('Closing this window clears the queue.'));
  assert.doesNotMatch(footer,/<a\b/);
  const about=html.match(/<dialog id="about"[\s\S]*?<\/dialog>/)[0];
  const repo='https://github.com/seanwo/SpamBeacon';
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
