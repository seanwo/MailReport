import test from './helpers/test.mjs';
import assert from 'node:assert/strict';
import {checkHaus,submitHaus} from '../extension/spamhaus.mjs';

const raw='Received: from test.invalid\r\nFrom: Sender <sender@example.invalid>\r\nSubject: Example\r\n continued\r\n\r\nThis is a local "test".';

test('exact Spamhaus endpoint, auth, payload, no credential forwarding',async t=>{
 const fetch=t.mock.method(global,'fetch',async()=>Response.json({id:'demo'}));
 const result=await submitHaus('fake',raw,'source-of-spam');
 assert.equal(fetch.mock.callCount(),1);
 const [url,opts]=fetch.mock.calls[0].arguments;
 assert.equal(url,'https://submit.spamhaus.org/portal/api/v1/submissions/add/email');
 assert.equal(opts.method,'POST');
 assert.equal(opts.redirect,'error');
 assert.equal(opts.credentials,'omit');
 assert.equal(opts.cache,'no-store');
 assert.deepEqual(opts.headers,{Authorization:'Bearer fake','Content-Type':'application/json'});
 assert.deepEqual(JSON.parse(opts.body),{threat_type:'source-of-spam',reason:'I received this unsolicited email and suspect it is spam.',source:{object:raw}});
 assert.deepEqual(result,{outcome:'submitted',label:'Submitted'});
});
test('fresh Spamhaus success requires a nonblank string ID and an effective 200',async()=>{
 for(const data of [{},{id:null},{id:123},{id:true},{id:['abc']},{id:{}},{id:''},{id:'  '},{id:'abc',status:500}]){
  global.fetch=async()=>Response.json(data);
  assert.equal((await submitHaus('fake',raw,'spam')).outcome,'uncertain',JSON.stringify(data));
 }
 global.fetch=async()=>Response.json({id:'abc',status:200},{status:403});
 assert.equal((await submitHaus('fake',raw,'spam')).outcome,'paused');
});
test('Spamhaus distinguishes duplicates, message failures, service pauses and uncertain delivery',async()=>{
 for(const [status,outcome,label] of [
  [208,'submitted',/Already reported/],
  [400,'paused',/Field unknown/],
  [401,'paused',/Access denied/],
  [403,'paused',/Access denied/],
  [413,'rejected',/Too large/],
  [429,'paused',/Rate limited/],
  [500,'uncertain',/Dashboard/]
 ]){
  global.fetch=async()=>Response.json({},{status});
  const result=await submitHaus('fake',raw,'spam');
  assert.equal(result.outcome,outcome,'HTTP '+status);
  assert.match(result.label,label,'HTTP '+status);
 }
});
test('unexpected or missing responses are never marked as sent',async()=>{
 for(const result of [async()=>new Response('<html>'),async()=>{throw Error()}]){
  global.fetch=result;
  assert.equal((await submitHaus('fake',raw,'source-of-spam')).outcome,'uncertain');
 }
});

test('category lookup sends only the key to the documented endpoint',async t=>{
 const fetch=t.mock.method(global,'fetch',async()=>Response.json([{code:'spam',type:'email'},{code:'source-of-spam',type:'ip'}]));
 assert.equal((await checkHaus('test-only')).category,'spam');
 assert.equal(fetch.mock.callCount(),1);
 const [url,opts]=fetch.mock.calls[0].arguments;
 assert.equal(url,'https://submit.spamhaus.org/portal/api/v1/lookup/threats-types');
 assert.equal(opts.method??'GET','GET');
 assert.equal(opts.credentials,'omit');
 assert.equal(opts.redirect,'error');
 assert.equal(opts.cache,'no-store');
 assert.deepEqual(opts.headers,{Authorization:'Bearer test-only'});
 assert.equal(opts.body,undefined);
});
test('lookup failures never supply a category or expose private diagnostics',async()=>{
 for(const [fetch,label] of [
  [async()=>new Response('<html>private</html>'),/Unexpected category response/],
  [async()=>Response.json({message:'private'},{status:429}),/rate limited/],
  [async()=>{throw Error('private')},/lookup failed/]
 ]){
  global.fetch=fetch;
  const result=await checkHaus('demo');
  assert.equal(result.category,undefined);
  assert.match(result.label,label);
  assert.doesNotMatch(result.label,/private/);
 }
});
test('prefer email-specific category and accept documented wildcard',async()=>{
 global.fetch=async()=>Response.json([{code:'source-of-spam',type:'email'},{code:'spam',type:'*'}]);
 assert.equal((await checkHaus('demo')).category,'source-of-spam');
 global.fetch=async()=>Response.json([{code:'source-of-spam',type:'*'}]);
 assert.equal((await checkHaus('demo')).category,'source-of-spam');
});
test('no compatible category means no fallback POST',async()=>{
 for(const value of [[{type:'ip',code:'spam'}],[],{status:401},[{type:'email',code:'phishing'}]]){
  global.fetch=async()=>Response.json(value);
  assert.equal((await checkHaus('demo')).category,undefined);
 }
 let calls=0;
 global.fetch=async()=>{calls++;throw Error('Unexpected request')};
 await assert.rejects(submitHaus('fake',raw,undefined),/category/);
 assert.equal(calls,0);
});
test('400 and 422 rejection hints never display source, token, or arbitrary response text',async()=>{
 for(const [message,pattern] of [['unable to parse email content',/Email source/],['invalid threat_type',/Threat category/],['missing reason',/Reason rejected/],['unknown',/Field unknown/]]){
  for(const status of [400,422]){
   let n=0;
   global.fetch=async()=>{n++;return Response.json({message:message+' private@mail.invalid SecretToken '+raw},{status})};
   const r=await submitHaus('SecretToken',raw,'spam');
   assert.match(r.label,pattern);assert.match(r.label,new RegExp('HTTP '+status));
   assert.doesNotMatch(r.label,/private|SecretToken|example.invalid/i);
   assert.equal(n,1);assert.equal(r.outcome,message==='unable to parse email content'?'rejected':'paused');
  }
 }
});
test('JSON API status and HTTP status can differ',async()=>{
 global.fetch=async()=>Response.json({status:400,message:'unable to parse email content'});
 const r=await submitHaus('demo',raw,'spam');
 assert.match(r.label,/HTTP 200 .*API 400.*spam.*Email source rejected/);
});
test('handles nested field locations and plain text server errors',async()=>{
 global.fetch=async()=>Response.json({detail:[{loc:['body','threat_type'],msg:'invalid'}]},{status:422});
 assert.match((await submitHaus('demo',raw,'spam')).label,/Threat category/);
 global.fetch=async()=>new Response('unable to parse email content',{status:400});
 assert.match((await submitHaus('demo',raw,'spam')).label,/Email source/);
});

test('an explicit malformed Spamhaus status cannot fall back to HTTP success',async t=>{
 let receipt;
 t.mock.method(global,'fetch',async()=>Response.json(receipt));
 for(const status of [[208],[200],null,false,'','bad','200','208',0,200.5,{}]){
  receipt={id:'receipt',status};
  assert.equal((await submitHaus('fake',raw,'spam')).outcome,'uncertain',JSON.stringify(status));
 }
 receipt={status:208};
 assert.equal((await submitHaus('fake',raw,'spam')).label,'Already reported');
 receipt={id:'receipt',status:200};
 assert.equal((await submitHaus('fake',raw,'spam')).label,'Submitted');
});
