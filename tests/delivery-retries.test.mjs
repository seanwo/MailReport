import test from './helpers/test.mjs';
import assert from 'node:assert/strict';
import {source,ready,badge,counts,orgControls,checkbox,assertOrgOutcome,original,addOrg,enableOrg,skipBatchWait} from './helpers/window.mjs';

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
