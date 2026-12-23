import test from './helpers/test.mjs';
import {createRow} from '../extension/queue.mjs';
import {createCard} from '../extension/cards.mjs';
import {views} from '../extension/views.mjs';
import assert from 'node:assert/strict';
import {source,launch,ready,find,badge,subject,removeButton,counts,orgControls,checkbox,assertOrgOutcome,original,addOrg,enableOrg} from './helpers/window.mjs';

// Keep the asynchronous boundary. Dedicated pacing tests check the actual delays.
function skipBatchWait(t){
  const schedule=global.setTimeout;
  t.mock.method(global,'setTimeout',(fn,ms,...args)=>
    ms===1000?setImmediate(fn,...args):schedule(fn,ms,...args));
}

test('queue counters focus the first matching card with its subject and overall status',async t=>{
  skipBatchWait(t);
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  ctx.add('Accepted');
  const accepted=els.list.children[0];
  const failed=addOrg(ctx,'Second step');
  els.jumpfailed.focus();
  els.jumpfailed.click();
  assert.equal(document.activeElement,els.jumpfailed);
  ctx.orgAnswers.push(400);
  await ctx.send();
  ctx.add('Older');ctx.add('Newest');
  const newest=els.list.children[0];
  for(const [button,card,label] of [
    [els.jumppending,newest,'Newest, pending'],
    [els.jumpsubmitted,accepted,'Accepted, submitted'],
    [els.jumpfailed,failed,'Second step, failed']
  ]){
    button.focus();
    button.click();
    assert.equal(document.activeElement===card,true);
    assert.equal(card.tabIndex,-1);
    assert.equal(card.attributes['aria-label'],label);
    assert.equal(card.scrollOptions.block,'nearest');
  }
});

test('only a fully successful summary expires and refresh cannot revive it',async t=>{
  const ctx=await ready(),{els}=ctx;
  t.mock.timers.enable({apis:['setTimeout']});
  ctx.add('One');
  ctx.answers.push(400);
  await ctx.send();
  t.mock.timers.tick(30000);
  assert.match(els.notice.textContent,/failed/);
  await ctx.send();
  t.mock.timers.tick(4999);
  assert.equal(els.notice.textContent,'All reports submitted.');
  els.keyToggle.click();els.done.click();
  t.mock.timers.tick(1);
  assert.equal(els.notice.textContent,'');
  els.keyToggle.click();els.done.click();
  assert.equal(els.notice.textContent,'');
  counts(els,1,0,1,0);
  assert.equal(els.send.textContent,'All Reports Submitted');
});

test('an interrupted batch keeps its dashboard warning through later acquisition feedback',async t=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('One');ctx.add('Two');
  const schedule=global.setTimeout;
  t.mock.method(global,'setTimeout',(fn,ms,...args)=>{
    if(ms===1000)throw Error('interrupted batch');
    return schedule(fn,ms,...args);
  });
  await ctx.send();
  assert.equal(ctx.posts.length,1);
  assert.match(els.notice.textContent,/Interrupted.*Spamhaus Dashboard/);
  ctx.add('Three');
  assert.equal(els.notice.textContent,'Message added.');
  assert.match(els.deliveryWarning.textContent,/Interrupted.*Spamhaus Dashboard/);
  removeButton(els.list.children[0]).click();
  assert.match(els.deliveryWarning.textContent,/Interrupted.*Spamhaus Dashboard/);
  els.clear.click();
  els.clearConfirm.click();
  assert.equal(els.deliveryWarning.textContent,'');
});

test('terms start unchecked and cancelling confirmation makes no requests',async()=>{
  const ctx=await launch(), {els}=ctx;
  els.keyToggle.click();
  await ctx.save();
  els.done.click();
  ctx.add('First');
  assert.equal(els.send.disabled,false);
  assert.equal(els.send.textContent,'Review Settings');
  assert.equal(els.reviewTerms.hidden,true);
  await els.send.click();
  assert.equal(ctx.checks,1);
  assert.equal(els.confirm.open,undefined);
  assert.equal(document.activeElement,els.ok);
  assert.equal(els.settings.hidden,false);
  await ctx.accept();
  els.done.click();
  assert.equal(els.send.disabled,false);
  await ctx.send(false);
  assert.equal(ctx.checks,1);
  assert.equal(ctx.posts.length,0);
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
  assert.equal(els.notice.textContent,'All reports submitted.');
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
  assert.equal(els.notice.textContent,'All reports submitted.');
  assert.equal(badge(els.list.children[1]),'Spamhaus · Submitted');
  assert.equal(els.send.disabled,true);
  removeButton(els.list.children[0]).click();
  counts(els,1,0,1,0);
  els.clear.click();
  assert.equal(els.clearDialog.open,true);
  els.clearConfirm.click();
  counts(els,0,0,0,0);assert.equal(els.ok.checked,true);
});

test('Spamhaus rate limits pause remaining sends and retries skip successes',async t=>{
  skipBatchWait(t);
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

test('Remove cannot take focus or change the queue during delivery and works again afterward',async t=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('In flight');
  const remove=removeButton(els.list.children[0]);
  const started=Promise.withResolvers(),response=Promise.withResolvers();
  const fetch=global.fetch;
  t.mock.method(global,'fetch',(url,opts)=>{
    if(opts.method!=='POST')return fetch(url,opts);
    started.resolve();
    return response.promise;
  });
  const sending=ctx.send();
  await started.promise;
  assert.equal(els.progress.hidden,false);
  assert.equal(remove.disabled,true);
  els.jumppending.focus();
  remove.focus();
  remove.click();
  assert.equal(document.activeElement,els.jumppending);
  counts(els,1,1,0,0);
  response.resolve(Response.json({id:'receipt'}));
  await sending;
  assert.equal(remove.disabled,false);
  remove.click();
  counts(els,0,0,0,0);
});

test('confirmed batches show progress in submission order and reset on completion',async t=>{
  skipBatchWait(t);
  const ctx=await ready(),{els}=ctx;
  assert.equal(els.send.textContent,'Submit Reports');
  assert.equal(els.send.disabled,true);
  ctx.add('Second in line');
  ctx.add('First in line');
  const mock=global.fetch,progress=[];
  global.fetch=async(url,opts)=>{
    if(opts.method==='POST')progress.push([els.progress.hidden,els.progress.value,els.progress.max,els.send.disabled,els.send.textContent,els.progressText.textContent]);
    return mock(url,opts);
  };
  await ctx.send();
  assert.deepEqual(progress,[
    [false,0,2,true,'Submitting…','Submitting 1 of 2 messages… 0% · Keep this window open.'],
    [false,1,2,true,'Submitting…','Submitting 2 of 2 messages… 50% · Keep this window open.']
  ]);
  assert.equal(els.progress.value,2);
  assert.equal(els.progressText.textContent,'');
  assert.equal(els.progress.hidden,true);
  assert.deepEqual(ctx.posts,['First in line','Second in line'].map(source));
  counts(els,2,0,2,0);
});

test('a single message stays at zero through both requests and finishes even on rejection',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'Both destinations');
  ctx.orgAnswers.push(400);
  const mock=global.fetch,progress=[];
  global.fetch=async(url,opts)=>{
    progress.push([els.progress.hidden,els.progress.value,els.progressText.textContent]);
    return mock(url,opts);
  };
  await ctx.send();
  assert.deepEqual(progress,[
    [true,'','Checking Spamhaus categories…'],
    [false,0,'Submitting 1 of 1 message… 0% · Keep this window open.'],
    [false,0,'Submitting 1 of 1 message… 0% · Keep this window open.']
  ]);
  assert.equal(els.progress.value,1);
  assert.equal(els.progress.hidden,true);
  counts(els,1,0,0,1);
});

test('Spam.org is optional, default off, disabled and unchecked without a key or acceptance',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.paste(original('First'));
  const card=els.list.children[0],box=checkbox(card);
  assert.equal(box.disabled,true);
  assert.equal(box.checked,false);
  assert.equal(orgControls(card).config.hidden,false);
  orgControls(card).config.click();
  assert.equal(document.activeElement,els.orgKey);
  els.orgKey.value='org-only';
  els.orgKey.oninput();
  assert.equal(els.orgCheck.hidden,true);
  assert.equal(els.orgSave.disabled,false);
  assert.equal(ctx.state.session.spamorgApiKey,undefined);
  await els.orgSave.click();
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
  await els.orgForget.click();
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

test('mixed delivery uses each service key only at its own endpoint and cancellation sends nothing',async t=>{
  const ctx=await ready();
  const requests=t.mock.method(global,'fetch');
  await enableOrg(ctx);
  addOrg(ctx,'Mixed');
  const org='https://api.spam.org/v1/report';
  const haus='https://submit.spamhaus.org/portal/api/v1/';
  const destinations=()=>requests.mock.calls.map(({arguments:[url,opts]})=>[url,opts.headers.Authorization]);
  await ctx.send(false);
  assert.deepEqual(destinations(),[[org,'Bearer org-only']]);
  await ctx.send();
  assert.deepEqual(destinations(),[
    [org,'Bearer org-only'],
    [haus+'lookup/threats-types','Bearer demo'],
    [haus+'submissions/add/email','Bearer demo'],
    [org,'Bearer org-only']
  ]);
  assert.deepEqual(ctx.posts,[original('Mixed')]);
  assert.deepEqual(ctx.orgPosts,[{body:original('Mixed'),auth:'Bearer org-only'}]);
});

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

test('optional choices enforce the byte boundary and lock after acceptance even on stale events',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  for(const bytes of [99,100]){
    ctx.paste(source('Size').padEnd(bytes,'x'));
    const box=checkbox(els.list.children[0]);
    assert.equal(box.disabled,bytes<100);
    box.checked=true;
    box.onchange();
    assert.equal(box.checked,bytes===100);
    await ctx.send();
    box.checked=!box.checked;
    box.onchange();
    assert.equal(box.checked,bytes===100);
    assert.equal(box.disabled,true);
  }
  assert.equal(ctx.orgPosts.length,1);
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
  assert.equal(orgControls(card).outcome.textContent,'Waiting for Spamhaus');
  assert.equal(orgControls(card).choice.hidden,false);
  assert.equal(checkbox(card).disabled,false);
  ctx.orgAnswers.push(400);
  await ctx.send();
  assert.equal(els.hausRetry.textContent,'1');
  assert.equal(els.orgNew.textContent,'1');
  assert.equal(badge(card),'Spamhaus · Already reported');
  assertOrgOutcome(card,'Failed');
  assert.equal(checkbox(card).checked,true);
  assert.equal(els.send.textContent,'Submit Reports');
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
  find(card,c=>c.attributes['aria-label']==='Why use Spam.org?').click();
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
  els.keyToggle.click();
  await els.orgForget.click();
  els.done.click();
  assertOrgOutcome(card,'Paused');
  assert.equal(els.send.textContent,'Review Settings');
  els.send.click();
  els.orgKey.value='restored';els.orgKey.oninput();
  await els.orgSave.click();
  els.done.click();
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

test('confirmation names both dashboards when both services have retries',async t=>{
  skipBatchWait(t);
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  ctx.add('Spamhaus failure');
  addOrg(ctx,'Spam.org failure');
  ctx.answers.push(200,400);
  ctx.orgAnswers.push(400);
  await ctx.send();
  counts(els,2,0,0,2);
  await ctx.send(false);
  assert.match(els.confirmText.textContent,/check the Spamhaus Dashboard and Spam.org My Complaints first/);
});

test('paused retries survive key removal, new reports, restoring access and a mixed batch',async t=>{
  skipBatchWait(t);
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const first=addOrg(ctx,'First');
  ctx.orgAnswers.push(429);
  await ctx.send();
  await els.orgForget.click();
  assertOrgOutcome(first,'Paused');
  assert.equal(els.send.textContent,'Review Settings');
  assert.equal(els.send.disabled,false);
  els.send.click();
  assert.equal(els.settings.hidden,false);
  assert.equal(document.activeElement,els.orgKey);
  els.done.click();
  ctx.add('Second');
  assert.equal(els.send.textContent,'Submit Reports');
  assert.equal(els.reviewTerms.hidden,false);
  assert.equal(els.reviewTerms.textContent,'Review Spam.org Settings to resume paused reports');
  await ctx.send();
  assert.equal(els.dependencies.textContent,'1 Spam.org report paused until settings are restored.');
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
  assert.equal(els.dependencies.textContent,'1 Spam.org report will wait for Spamhaus to accept the corresponding message. Spam.org retries skip Spamhaus.');
  assert.deepEqual(ctx.posts,[original('First'),source('Second'),original('Third')]);
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),['First','Third','First'].map(original));
  counts(els,3,0,3,0);
});

test('new arrivals during confirmation and sending stay out of that batch',async()=>{
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'Original');
  const pending=els.send.click();
  assert.equal(els.confirmTitle.textContent,'Submit reports?');
  assert.equal(els.confirmSend.textContent,'Confirm Submission');
  assert.equal(els.send.textContent,'Submit Reports');
  assert.equal(els.send.disabled,true);
  await ctx.capture({raw:original('After dialog')});
  const mock=global.fetch;
  global.fetch=async(url,opts)=>{
    if(url.endsWith('/add/email'))await ctx.capture({raw:original('During send')});
    return mock(url,opts);
  };
  els.confirmSend.click();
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

test('Spam.org rate limit leaves later second steps pending while Spamhaus continues',async t=>{
  skipBatchWait(t);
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

test('one bad original waits while an unrelated message completes both steps',async t=>{
  skipBatchWait(t);
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  addOrg(ctx,'Good');
  const rejected=addOrg(ctx,'Bad');
  ctx.answers.push(400);
  await ctx.send();
  assert.equal(orgControls(rejected).outcome.textContent,'Waiting for Spamhaus');
  assert.equal(els.notice.textContent,'1 submitted · 1 failed');
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),[original('Good')]);
  counts(els,2,0,1,1);
  await ctx.send();
  assert.deepEqual(ctx.posts,['Bad','Good','Bad'].map(original));
  assert.deepEqual(ctx.orgPosts.map(p=>p.body),['Good','Bad'].map(original));
  counts(els,2,0,2,0);
});

test('one privacy disclosure and fixed reasons match the selected services',async()=>{
  const ctx=await ready(),{els}=ctx;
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

test('an uncertain report keeps its warning across unrelated removal, cancellation and failed preflight',async t=>{
  const ctx=await ready(),{els}=ctx;
  t.mock.timers.enable({apis:['setTimeout']});
  ctx.add('Unconfirmed');
  const affected=els.list.children[0];
  ctx.answers.push(500);
  await ctx.send();
  assert.match(els.notice.textContent,/Unconfirmed/);
  ctx.add('Unrelated');
  removeButton(els.list.children[0]).click();
  assert.match(els.deliveryWarning.textContent,/Unconfirmed.*Spamhaus Dashboard/);
  ctx.paste('incomplete');
  t.mock.timers.tick(30000);
  assert.equal(els.notice.textContent,'');
  await ctx.send(false);
  assert.match(els.deliveryWarning.textContent,/Unconfirmed/);
  ctx.state.abortRead=true;
  await ctx.send();
  assert.match(els.notice.textContent,/No email sent/);
  assert.match(els.deliveryWarning.textContent,/Unconfirmed/);
  assert.equal(ctx.posts.length,1);
  ctx.add('Still pending');
  removeButton(affected).click();
  assert.equal(els.deliveryWarning.textContent,'');
  assert.equal(els.notice.textContent,'');
  counts(els,1,1,0,0);
});

test('removing a completed card keeps the remaining rate limit and updates the counts',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Completed');
  await ctx.send();
  const completed=els.list.children[0];
  ctx.add('Rate limited');
  ctx.answers.push(429);
  await ctx.send();
  removeButton(completed).click();
  assert.match(els.notice.textContent,/^1 failed\nSpamhaus · Rate limited/);
  await ctx.send();
  assert.equal(els.notice.textContent,'All reports submitted.');
  assert.equal(els.deliveryWarning.textContent,'');
});

test('each service warning follows only its affected cards',async t=>{
  skipBatchWait(t);
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  ctx.add('Primary only');
  const primary=els.list.children[0];
  const both=addOrg(ctx,'Both');
  ctx.answers.push(200,429);
  ctx.orgAnswers.push(500);
  await ctx.send();
  assert.match(els.notice.textContent,/Spamhaus · Rate limited/);
  assert.match(els.notice.textContent,/Spam.org · Delivery uncertain/);
  ctx.add('Unrelated');
  removeButton(primary).click();
  assert.doesNotMatch(els.deliveryWarning.textContent,/Rate limited/);
  assert.match(els.deliveryWarning.textContent,/Spam.org · Delivery uncertain/);
  removeButton(both).click();
  assert.equal(els.deliveryWarning.textContent,'');
  assert.equal(ctx.posts.length,2);
  assert.equal(ctx.orgPosts.length,1);
});

test('service rows keep the same badges and information buttons after submission',async()=>{
  const ctx=await ready();
  await enableOrg(ctx);
  const card=addOrg(ctx,'Aligned statuses');
  const rows=card.children.filter(el=>el.className==='serviceRow');
  assert.equal(rows.length,2);
  const badges=rows.map(row=>find(row,el=>el.attributes.role==='status'));
  const buttons=rows.map(row=>find(row,el=>el.className==='info'));
  assert.deepEqual(badges.map(el=>el.attributes['aria-label']),['Spamhaus','Spam.org']);
  assert.deepEqual(badges.map(el=>el.textContent),['Pending','Pending']);
  assert.equal(orgControls(card).name.hidden,true);
  await ctx.send();
  assertOrgOutcome(card,'Submitted');
  rows.forEach((row,i)=>{
    assert.ok(card.contains(row));
    assert.ok(row.contains(badges[i]));
    assert.ok(row.contains(buttons[i]));
    assert.equal(badges[i].textContent,'Submitted');
    assert.equal(row.children.at(-2),buttons[i]);
    assert.ok(row.children.at(-1).contains(badges[i]));
  });
});

test('the in-flight service drives the waiting hint and both sending badges',async()=>{
  const ctx=await ready();
  await enableOrg(ctx);
  const card=addOrg(ctx,'Both');
  const respond=global.fetch,observed=[];
  global.fetch=async(url,opts)=>{
    if(opts.method==='POST'){
      const {outcome}=orgControls(card);
      assert.equal(outcome.hidden,false);
      observed.push([badge(card),outcome.textContent]);
    }
    return respond(url,opts);
  };
  await ctx.send();
  assert.deepEqual(observed,[
    ['Spamhaus · Sending…','Waiting for Spamhaus'],
    ['Spamhaus · Submitted','Sending…']
  ]);
  assertOrgOutcome(card,'Submitted');
});

test('a rejected message keeps its failure summary when a later banner expires',async t=>{
  const ctx=await ready(),{els}=ctx;
  t.mock.timers.enable({apis:['setTimeout']});
  ctx.add('Rejected');
  const failed=els.list.children[0];
  ctx.answers.push(400);
  await ctx.send();
  ctx.add('Unrelated');
  t.mock.timers.tick(5000);
  assert.equal(els.notice.textContent,'');
  assert.equal(els.deliveryWarning.textContent,'1 failed · 1 pending');
  removeButton(failed).click();
  assert.equal(els.deliveryWarning.textContent,'');
  assert.equal(els.notice.textContent,'');
});

test('removing the last failed card never claims successful submission',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Failed');
  ctx.answers.push(500);
  await ctx.send();
  removeButton(els.list.children[0]).click();
  assert.equal(els.notice.textContent,'');
  assert.equal(els.deliveryWarning.textContent,'');
  counts(els,0,0,0,0);
});

test('changing the primary display label cannot change the dependency state',async()=>{
  await launch();
  const row=createRow(original('Display only'),'paste');
  row.reports.org='pending';
  row.reports.results.haus={label:'Sending…'};
  const {card,draw,dispose}=createCard(row,{ui:{info(){}}});
  const context={busy:true,availability:{org:{ready:true,hasKeys:true}}};
  draw(context);
  assert.equal(orgControls(card).outcome.textContent,'Pending');
  row.reports.results.haus.label='Different wording';
  row.reports.inFlight='haus';
  draw(context);
  assert.equal(orgControls(card).outcome.textContent,'Waiting for Spamhaus');
  row.reports.inFlight=null;
  draw(context);
  assert.equal(orgControls(card).outcome.textContent,'Pending');
  dispose();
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

test('rebuilding a card preserves the original, input history, receipt and retry state',async()=>{
  const {els}=await launch();
  const ui=views(id=>els[id],()=>{},()=>{});
  const row=createRow(original('Rebuild'),'file');
  row.inputs.add('paste');
  row.reports.haus='submitted';
  row.reports.org='failed';
  row.reports.results.haus={outcome:'submitted',label:'Already reported'};
  row.reports.results.org={outcome:'uncertain',label:'Check the dashboard before retrying.'};
  const saved=structuredClone(row);
  const context={busy:false,availability:{org:{ready:true,hasKeys:true}}};
  for(const tone of ['added','duplicate']){
    const {card,draw,highlight,dispose}=createCard(row,{ui});
    draw(context);
    highlight(tone);
    assert.equal(badge(card),'Spamhaus · Already reported');
    assertOrgOutcome(card,'Failed');
    const error=find(card,el=>el.className==='errorText'&&!el.hidden);
    assert.equal(error.textContent,'Check the dashboard before retrying.');
    const details=find(card,el=>el.tag==='details');
    details.open=true;
    details.ontoggle();
    assert.equal(find(details,el=>el.tag==='pre').textContent,saved.raw);
    assert.deepEqual(row,saved);
    dispose();
    assert.deepEqual(row,saved);
  }
});

test('a previous confirmation cannot authorize a later batch when its dialog is dismissed',async t=>{
  const ctx=await ready(),{els}=ctx;
  ctx.add('Confirmed');
  await ctx.send();
  ctx.add('Dismissed');
  const requests=t.mock.method(global,'fetch');
  const pending=els.send.click();
  assert.equal(els.confirm.open,true);
  assert.equal(els.confirm.returnValue,'');
  els.confirm.close();
  await pending;
  assert.equal(requests.mock.callCount(),0);
  assert.equal(els.progress.hidden,true);
  assert.equal(els.progressText.textContent,'');
  assert.equal(els.send.disabled,false);
  counts(els,2,1,1,0);
});

test('malformed Spamhaus statuses pause later messages and never unlock Spam.org',async t=>{
  skipBatchWait(t);
  for(const receipt of [{status:[208]},{status:'bad',id:'receipt'}]){
    const ctx=await ready();
    await enableOrg(ctx);
    addOrg(ctx,'Waiting');
    addOrg(ctx,'Malformed');
    let attempts=0;
    const respond=global.fetch;
    global.fetch=async(url,opts)=>{
      if(!url.endsWith('/add/email'))return respond(url,opts);
      attempts++;
      return Response.json(receipt);
    };
    await ctx.send();
    assert.equal(ctx.orgPosts.length,0);
    assert.equal(attempts,1);
    counts(ctx.els,2,1,0,1);
    assert.match(ctx.els.notice.textContent,/Unconfirmed.*Spamhaus Dashboard/);
  }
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

test('deselecting the last paused operation clears only its service warning',async t=>{
  skipBatchWait(t);
  for(const inline of [true,false]){
    const ctx=await ready(),{els}=ctx;
    await enableOrg(ctx);
    const waiting=addOrg(ctx,'Waiting');
    const attempted=addOrg(ctx,'Attempted');
    ctx.answers.push(200,429);
    ctx.orgAnswers.push(500);
    await ctx.send();
    if(!inline)ctx.add('Unrelated');
    removeButton(attempted).click();
    const warning=inline?els.notice:els.deliveryWarning;
    assert.match(warning.textContent,/Spam.org · Delivery uncertain/);
    const choice=checkbox(waiting);
    choice.checked=false;
    choice.onchange();
    assert.doesNotMatch(warning.textContent,/Spam.org/);
    assert.match(warning.textContent,/Spamhaus · Rate limited/);
    choice.checked=true;
    choice.onchange();
    assert.doesNotMatch(warning.textContent,/Spam.org/);
    assert.equal(ctx.orgPosts.length,1);
  }
});

test('a rejected primary message cannot retain a deselected secondary warning',async t=>{
  skipBatchWait(t);
  const ctx=await ready(),{els}=ctx;
  await enableOrg(ctx);
  const remaining=addOrg(ctx,'Rejected');
  const attempted=addOrg(ctx,'Uncertain');
  ctx.answers.push(200,400);
  ctx.orgAnswers.push(500);
  await ctx.send();
  removeButton(attempted).click();
  const choice=checkbox(remaining);
  choice.checked=false;
  choice.onchange();
  assert.equal(els.notice.textContent,'1 failed');
  assert.equal(els.deliveryWarning.textContent,'');
  await ctx.send(false);
  assert.equal(els.orgLine.hidden,true);
  assert.equal(ctx.orgPosts.length,1);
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
