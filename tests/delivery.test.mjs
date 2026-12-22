import test from 'node:test';
import assert from 'node:assert/strict';
import {source,launch,ready,find,badge,subject,counts,orgLine,checkbox,assertOrgOutcome,original,addOrg,enableOrg} from './helpers/window.mjs';

// Keep the asynchronous boundary. Dedicated pacing tests check the actual delays.
function skipBatchWait(t){
  const schedule=global.setTimeout;
  t.mock.method(global,'setTimeout',(fn,ms,...args)=>
    ms===1000?setImmediate(fn,...args):schedule(fn,ms,...args));
}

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
  els.keyToggle.onclick();els.done.onclick();
  t.mock.timers.tick(1);
  assert.equal(els.notice.textContent,'');
  els.keyToggle.onclick();els.done.onclick();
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
});

test('terms start unchecked and cancelling confirmation makes no requests',async()=>{
  const ctx=await launch(), {els}=ctx;
  els.keyToggle.onclick();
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
  els.list.children[0].children[0].children[1].onclick();
  counts(els,1,0,1,0);
  els.clear.onclick();
  assert.equal(els.clearDialog.open,true);
  els.clearConfirm.onclick();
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
    [false,1,2,true,'Submitting…','Submitting 1 of 2 messages… 50% · Keep this window open.'],
    [false,2,2,true,'Submitting…','Submitting 2 of 2 messages… 100% · Keep this window open.']
  ]);
  assert.equal(els.progressText.textContent,'');
  assert.equal(els.progress.hidden,true);
  assert.deepEqual(ctx.posts,['First in line','Second in line'].map(source));
  counts(els,2,0,2,0);
});

test('Spam.org is optional, default off, disabled and unchecked without a key or acceptance',async()=>{
  const ctx=await ready(),{els}=ctx;
  ctx.paste(original('First'));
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
  assert.equal(orgLine(rejected).children[1].textContent,'Waiting for Spamhaus');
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
