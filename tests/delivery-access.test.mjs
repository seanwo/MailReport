import test from './helpers/test.mjs';
import assert from 'node:assert/strict';
import {source,ready,counts,orgControls,checkbox,assertOrgOutcome,original,addOrg,enableOrg} from './helpers/window.mjs';

test('lost Spamhaus access blocks all requests and retains the key for recovery',async t=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const card=addOrg(ctx,'Check primary access');
  const requests=t.mock.method(global,'fetch');
  const pending=els.send.click();
  ctx.deniedOrigin='https://submit.spamhaus.org/*';
  els.confirmSend.click();
  await pending;
  assert.equal(requests.mock.callCount(),0);
  assert.match(els.notice.textContent,/Spamhaus.*site access.*No email sent/);
  assert.equal(checkbox(card).checked,false);
  assert.equal(els.send.textContent,'Review Settings');
  els.send.click();
  assert.match(els.keyInfo.textContent,/submit\.spamhaus\.org/);
  assert.equal(document.activeElement,els.check);
  await els.check.click();
  assert.equal(requests.mock.callCount(),0);
  assert.equal(ctx.state.session.apiKey,'demo');
  assert.deepEqual(ctx.permissions,[]);
  ctx.deniedOrigin=null;
  await els.check.click();
  els.done.click();
  assert.equal(requests.mock.callCount(),1);
  assert.equal(ctx.posts.length,0);
  await ctx.send();
  assert.deepEqual(ctx.posts,[original('Check primary access')]);
  assert.deepEqual(ctx.orgPosts,[]);
});

test('losing Spam.org access or either session key during confirmation blocks all requests',async t=>{
  for(const loss of ['access','apiKey','spamorgApiKey']){
    const ctx=await ready(),{els}=ctx;
    await enableOrg(ctx);
    const card=addOrg(ctx,'Check again');
    const requests=t.mock.method(global,'fetch');
    const pending=els.send.click();
    assert.equal(els.confirm.open,true);
    if(loss==='access')ctx.deniedOrigin='https://api.spam.org/*';
    else delete ctx.state.session[loss];
    els.confirmSend.click();
    await pending;
    assert.equal(requests.mock.callCount(),0,loss);
    assert.deepEqual(ctx.permissions,[]);
    assert.match(els.notice.textContent,/No email sent/);
    counts(els,1,1,0,0);
    assert.equal(checkbox(card).checked,false);
    assert.equal(checkbox(card).disabled,true);
    els.keyToggle.click();
    if(loss==='access'){
      assert.match(els.orgKeyInfo.textContent,/api\.spam\.org/);
      assert.equal(els.orgCheck.hidden,false);
    }else{
      const status=loss==='apiKey'?els.keyText:els.orgKeyText;
      assert.equal(status.textContent,'Not configured');
    }
    requests.mock.restore();
  }
});

test('an aborted credential read after confirmation sends nothing and requires a new confirmation',async t=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Keep queued');
  const requests=t.mock.method(global,'fetch');
  ctx.state.abortRead=true;
  await ctx.send();
  assert.equal(els.notice.textContent,'Could not prepare submission. No email sent.');
  assert.equal(els.send.disabled,false);
  counts(els,1,1,0,0);
  ctx.state.abortRead=false;
  await ctx.send(false);
  assert.equal(requests.mock.callCount(),0);
  await ctx.send();
  assert.deepEqual(ctx.posts,[source('Keep queued')]);
});

test('a denied Spam.org recheck directs users to Check API and allows explicit recovery',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const card=addOrg(ctx,'Lost access');
  els.keyToggle.click();
  ctx.deniedOrigin='https://api.spam.org/*';
  await els.orgCheck.click();
  els.done.click();
  assert.equal(ctx.orgChecks.length,1);
  assert.equal(checkbox(card).disabled,true);
  assert.equal(checkbox(card).checked,false);
  const {config}=orgControls(card);
  assert.equal(config.hidden,false);
  config.click();
  assert.equal(document.activeElement,els.orgCheck);
  ctx.deniedOrigin=null;
  await els.orgCheck.click();
  assert.equal(ctx.orgChecks.length,2);
  assert.equal(checkbox(card).disabled,false);
  assert.equal(checkbox(card).checked,false);
  assert.deepEqual(ctx.orgPosts,[]);
});

test('restricted site access blocks only Spam.org without requesting permissions or sending credentials',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.deniedOrigin='https://api.spam.org/*';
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

test('delivery checks the saved key without overwriting Settings feedback or its timer',async t=>{
  const ctx=await ready(),{els}=ctx;
  t.mock.timers.enable({apis:['setTimeout']});
  await els.check.click();
  assert.equal(els.lookup.textContent,'Connected to Spamhaus');
  t.mock.timers.tick(1000);
  ctx.add('Local only');
  ctx.denied=true;
  await ctx.send();
  assert.match(els.notice.textContent,/Lookup denied/);
  assert.deepEqual(ctx.posts,[]);
  assert.equal(els.lookup.textContent,'Connected to Spamhaus');
  assert.equal(els.dismissKey.hidden,false);
  t.mock.timers.tick(2000);
  assert.equal(els.lookup.textContent,'');
  assert.equal(els.dismissKey.hidden,true);
  ctx.denied=false;
  assert.equal(els.send.textContent,'Review Settings');
  els.send.click();
  assert.equal(document.activeElement,els.check);
  await els.check.click();
  els.done.click();
  assert.deepEqual(ctx.posts,[]);
  await ctx.send();
  assert.equal(ctx.posts.length,1);
  assert.equal(els.lookup.textContent,'');
  assert.equal(els.lookup.className,'');
});

test('preflight leaves a draft and its validation error alone while using the saved key',async t=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Saved credentials');
  els.key.value='invalid draft';
  els.key.oninput();
  await els.save.click();
  const error=els.keyInfo.textContent;
  assert.match(error,/Paste only the API key/);
  const requests=t.mock.method(global,'fetch');
  await ctx.send();
  assert.deepEqual(requests.mock.calls.map(c=>c.arguments[1].headers.Authorization),['Bearer demo','Bearer demo']);
  assert.equal(els.key.value,'invalid draft');
  assert.equal(els.keyInfo.textContent,error);
  assert.equal(els.lookup.textContent,'');
});

test('a rejected saved key blocks optional reporting until a successful recheck',async()=>{
  for(const status of [401,403]){
    const ctx=await ready(),{els}=ctx;
    await enableOrg(ctx);
    const card=addOrg(ctx,'Selected');
    els.keyToggle.click();
    ctx.orgCheckStatus=status;
    await els.orgCheck.click();
    assert.equal(els.orgForget.hidden,false);
    assert.equal(ctx.state.session.spamorgApiKey,'org-only');
    els.done.click();
    assert.equal(checkbox(card).disabled,true);
    assert.equal(checkbox(card).checked,false);
    els.keyToggle.click();
    ctx.orgCheckStatus=503;
    await els.orgCheck.click();
    assert.equal(checkbox(card).disabled,true);
    els.done.click();
    await ctx.send();
    assert.equal(ctx.posts.length,1);
    assert.equal(ctx.orgPosts.length,0);
    ctx.paste(original('Another'));
    const next=checkbox(els.list.children[0]);
    assert.equal(next.disabled,true);
    els.keyToggle.click();
    ctx.orgCheckStatus=0;
    await els.orgCheck.click();
    assert.equal(next.disabled,false);
    assert.equal(next.checked,false);
  }
});

test('a denied submission keeps the accepted first step and requires recovery and confirmation',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const card=addOrg(ctx,'Retry');
  ctx.orgAnswers.push(401);
  await ctx.send();
  assertOrgOutcome(card,'Paused');
  assert.equal(els.send.textContent,'Review Settings');
  els.send.click();
  assert.equal(document.activeElement,els.orgCheck);
  els.orgKey.value='replacement';
  els.orgKey.oninput();
  await els.orgSave.click();
  els.done.click();
  await ctx.send(false);
  assert.equal(ctx.orgPosts.length,1);
  await ctx.send();
  assert.equal(ctx.posts.length,1);
  assert.equal(ctx.orgPosts.length,2);
  assert.equal(ctx.orgPosts[1].auth,'Bearer replacement');
  assertOrgOutcome(card,'Submitted');
});

test('a forbidden primary submission requires a new key check while preserving the retry',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Retry after recovery');
  ctx.answers.push(403);
  await ctx.send();
  assert.equal(els.send.textContent,'Review Settings');
  els.send.click();
  assert.match(els.keyText.textContent,/Access denied/);
  await els.check.click();
  els.done.click();
  await ctx.send(false);
  assert.equal(els.hausRetry.textContent,'1');
  assert.equal(ctx.posts.length,1);
});
