import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,readFile,submit,checkApi,visibleSource} from '../extension/core.mjs';
const raw='Received: from test.invalid\r\nFrom: Sender <sender@example.invalid>\r\nSubject: Example\r\n continued\r\n\r\nThis is a local "test".';
test('keeps message verbatim and unfolds summary',async()=>{
 assert.equal(inspect(raw).subject,'Example continued');
 assert.equal(await readFile(new File([raw],'demo.eml')),raw);
 assert.throws(()=>inspect('Hello world'));
 assert.throws(()=>inspect(raw.split('\r\n\r\n')[0]));
 assert.throws(()=>inspect(raw+'é'.repeat(75000)));
 await assert.rejects(readFile(new File([raw],'demo.msg')));
 await assert.rejects(readFile(new File([new Uint8Array([255])],'demo.eml')));
});
test('only capture matching visible source views',()=>{
 global.location={origin:'https://mail.google.com',search:'?view=om'};
 global.document={querySelectorAll:()=>[{getClientRects:()=>[],textContent:'bad'},{getClientRects:()=>[1],textContent:raw}]};
 assert.equal(visibleSource().raw,raw);
 location.search='';assert.deepEqual(visibleSource(),{});
 location.origin='https://outlook.live.com';assert.equal(visibleSource().raw,raw);
 location.origin='https://example.org';assert.deepEqual(visibleSource(),{});
});
test('exact Spamhaus endpoint, auth, payload, no credential forwarding',async()=>{
 global.fetch=async(url,opts)=>{
  assert.equal(url,'https://submit.spamhaus.org/portal/api/v1/submissions/add/email');
  assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');
  assert.equal(opts.headers.Authorization,'Bearer fake');
  assert.deepEqual(JSON.parse(opts.body),{threat_type:'source-of-spam',reason:'demo',source:{object:raw}});
  return Response.json({id:'demo'});
 };
 assert.equal((await submit('fake',raw,'demo','source-of-spam')).done,true);
});
for(const code of [208,400,401,403,429,500]){
 test('response '+code,async()=>{
  global.fetch=async()=>Response.json({status:code},{status:code});
  const r=await submit('fake',raw,'demo','source-of-spam');
  assert.equal(!!r.done,code===208);
  assert.equal(!!r.stop,code!==208);
 });
}
test('unexpected or missing responses are never marked as sent',async()=>{
 for(const result of [async()=>new Response('<html>'),async()=>{throw Error()}]){
  global.fetch=result;
  assert.equal((await submit('fake',raw,'demo','source-of-spam')).stop,true);
 }
});
function simulateSource({selection='',origin='https://outlook.live.com',search='',nodes=[],activeElement=null,dialogs=[]}={}){
 global.location={origin,search};
 global.document={getSelection:()=>selection,activeElement,querySelectorAll:selector=>selector.startsWith('[role=')?dialogs:nodes};
 return visibleSource();
}
test('selected raw message works when the layout changes',()=>{
 assert.equal(simulateSource({selection:raw}).raw,raw);
 assert.equal(simulateSource({selection:raw,origin:'https://mail.google.com'}).raw,raw);
 assert.deepEqual(simulateSource({selection:raw,origin:'https://other.example'}),{});
});
test('headers alone are not sufficient for a report',()=>{
 assert.deepEqual(simulateSource({selection:raw.split('\r\n\r\n')[0]}),{headersOnly:true});
 assert.deepEqual(simulateSource({selection:raw+'1'.repeat(150000)}),{large:true});
});
test('capture selected text in textarea',()=>{
 const activeElement={tagName:'TEXTAREA',value:raw,selectionStart:0,selectionEnd:raw.length};
 assert.equal(simulateSource({activeElement}).raw,raw);
});
test('Outlook plain div in a visible modal with rendered line breaks',()=>{
 const div={getClientRects:()=>[1],childElementCount:8,textContent:raw.replace(/[\r\n]/g,''),innerText:raw};
 const modal={getClientRects:()=>[1],querySelectorAll:q=>q==='div,section'?[div]:[]};
 assert.equal(simulateSource({dialogs:[modal]}).raw,raw);
 modal.getClientRects=()=>[];
 assert.deepEqual(simulateSource({dialogs:[modal]}),{});
});
test('Gmail original and same-origin Outlook dialog frame',()=>{
 const pre={getClientRects:()=>[1],textContent:raw};
 assert.equal(simulateSource({nodes:[pre],origin:'https://mail.google.com',search:'?view=om'}).raw,raw);
 const frame={getClientRects:()=>[1],contentDocument:{body:pre}};
 const modal={getClientRects:()=>[1],querySelectorAll:q=>q==='iframe'?[frame]:[]};
 assert.equal(simulateSource({dialogs:[modal]}).raw,raw);
 frame.contentDocument=null;
 assert.deepEqual(simulateSource({dialogs:[modal]}),{});
});
test('category lookup sends only the key to the documented endpoint',async()=>{
 global.fetch=async(url,opts)=>{
  assert.equal(url,'https://submit.spamhaus.org/portal/api/v1/lookup/threats-types');
  assert.equal(opts.credentials,'omit');
  assert.equal(opts.redirect,'error');
  assert.equal(opts.headers.Authorization,'Bearer test-only');
  assert.equal(opts.body,undefined);
  return Response.json([{code:'spam',type:'email'},{code:'source-of-spam',type:'ip'}]);
 };
 assert.equal((await checkApi('test-only')).category,'spam');
});
test('prefer email-specific category and accept documented wildcard',async()=>{
 global.fetch=async()=>Response.json([{code:'source-of-spam',type:'email'},{code:'spam',type:'*'}]);
 assert.equal((await checkApi('demo')).category,'source-of-spam');
 global.fetch=async()=>Response.json([{code:'source-of-spam',type:'*'}]);
 assert.equal((await checkApi('demo')).category,'source-of-spam');
});
test('no compatible category means no fallback POST',async()=>{
 for(const value of [[{type:'ip',code:'spam'}],[],{status:401},[{type:'email',code:'phishing'}]]){
  global.fetch=async()=>Response.json(value);
  assert.equal((await checkApi('demo')).category,undefined);
 }
 await assert.rejects(submit('fake',raw,'demo',undefined));
});
test('400 and 422 rejection hints never display source, token, or arbitrary response text',async()=>{
 for(const [message,pattern] of [['unable to parse email content',/Email source/],['invalid threat_type',/Threat category/],['missing reason',/Reason rejected/],['unknown',/Field unknown/]]){
  for(const status of [400,422]){
   let n=0;
   global.fetch=async()=>{n++;return Response.json({message:message+' private@mail.invalid SecretToken '+raw},{status})};
   const r=await submit('SecretToken',raw,'demo','spam');
   assert.match(r.label,pattern);assert.match(r.label,new RegExp('HTTP '+status));
   assert.doesNotMatch(r.label,/private|SecretToken|example.invalid/i);
   assert.equal(n,1);assert.equal(r.stop,true);
  }
 }
});
test('JSON API status and HTTP status can differ',async()=>{
 global.fetch=async()=>Response.json({status:400,message:'unable to parse email content'});
 const r=await submit('demo',raw,'demo','spam');
 assert.match(r.label,/HTTP 200 .*API 400.*spam.*Email source rejected/);
});
test('handles nested field locations and plain text server errors',async()=>{
 global.fetch=async()=>Response.json({detail:[{loc:['body','threat_type'],msg:'invalid'}]},{status:422});
 assert.match((await submit('demo',raw,'demo','spam')).label,/Threat category/);
 global.fetch=async()=>new Response('unable to parse email content',{status:400});
 assert.match((await submit('demo',raw,'demo','spam')).label,/Email source/);
});
