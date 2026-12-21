import test from 'node:test';
import assert from 'node:assert/strict';
import {html,manifest,source,profile,launch,ready,counts,checkbox,addOrg,enableOrg} from './helpers/window.mjs';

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

test('controls have unique IDs, valid references and safe external links',()=>{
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
  for(const id of ['key','orgKey']){
    const field=settings.match(new RegExp('<input [^>]*id="'+id+'"[^>]*>'))[0];
    assert.match(field,/type="password"/);
    assert.match(field,/autocomplete="off"/);
  }
  assert.doesNotMatch(html,/\son\w+=|<style>/i);
  assert.match(manifest.content_security_policy.extension_pages,/connect-src https:\/\/submit.spamhaus.org https:\/\/api.spam.org;/);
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
  const reopened=await launch(state);
  reopened.add('Pending');
  assert.equal(reopened.els.keyText.textContent,'Storage error');
  assert.equal(reopened.els.send.textContent,'Review Settings');
  assert.equal(reopened.checks,0);
  delete state.session.apiKey;
  const restarted=await launch(state);
  assert.equal(restarted.els.keyText.textContent,'Storage error');
  await restarted.els.forget.onclick();
  assert.equal(restarted.els.keyText.textContent,'Not configured');
  assert.equal(state.record,undefined);
  assert.equal(state.session.apiKey,undefined);
});

test('typing a key and changing another message leave existing cards untouched',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const first=addOrg(ctx,'First');
  let draws=0;
  Object.defineProperty(first,'className',{set(){draws++}});
  const second=addOrg(ctx,'Second');
  assert.equal(draws,0);
  assert.equal(checkbox(second).checked,true);
  els.keyToggle.onclick();
  draws=0;
  els.key.value='draft';
  els.key.oninput();
  assert.equal(els.save.hidden,false);
  assert.equal(draws,0);
});
