import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,readFile,submit,checkApi,visibleSource} from '../extension/core.mjs';
const raw='Received: from test.invalid\r\nFrom: Sender <sender@example.invalid>\r\nSubject: Example\r\n continued\r\n\r\nThis is a local "test".';
test('keeps message verbatim and unfolds summary',async()=>{
 assert.equal(inspect(raw).subject,'Example continued');
 assert.equal(await readFile(new File([raw],'demo.eml')),raw);
 assert.throws(()=>inspect('Hello world'));
 assert.throws(()=>inspect(raw.split('\r\n\r\n')[0]));
 assert.throws(()=>inspect(raw+'é'.repeat(75000)),/150 KB limit.*cannot truncate/);
 await assert.rejects(readFile(new File([raw],'demo.msg')));
 await assert.rejects(readFile(new File([new Uint8Array([255])],'demo.eml')));
});
const message=(subject,from='sender@example.invalid')=>
  'From: '+from+'\r\nDate: 1 Jan 2025\r\nSubject: '+subject+'\r\n\r\nLocal test only.';
const encoded=text=>'=?UTF-8?B?'+Buffer.from(text).toString('base64')+'?=';

test('decodes UTF-8 Base64 for both labels without changing the original or size',()=>{
 const original=message(encoded('Updates for 東京 ✨'),encoded('André López')+' <test@example.invalid>');
 const row=inspect(original);
 assert.equal(row.subject,'Updates for 東京 ✨');
 assert.equal(row.from,'André López <test@example.invalid>');
 assert.equal(row.raw,original);
 assert.equal(row.bytes,Buffer.byteLength(original));
});
test('joins adjacent encoded words across folded lines and preserves plain text',()=>{
 const title='Re: =?utf-8?q?Caf=c3=a9_?=\r\n\t'+encoded('☕')+'  =?UTF-8?Q?=5F=3F?= today';
 assert.equal(inspect(message(title)).subject,'Re: Café ☕_? today');
 assert.equal(inspect(message('=?ISO-8859-1?Q?Ol=E1_mundo?=')).subject,'Olá mundo');
 assert.equal(inspect(message('=?windows-1252?B?gA==?=')).subject,'€');
});
test('malformed words remain literal without hiding adjacent valid words',()=>{
 for(const bad of ['=?unknown-charset?Q?Hi?=','=?UTF-8?Q?bad=ZZ?=','=?UTF-8?B?!!!?=',
   '=?UTF-8?B?/w==?=','=?UTF-8?Q?bad=F?=','=?UTF-8?B?unfinished']){
   const title=encoded('One')+' '+bad+' '+encoded('Two');
   assert.equal(inspect(message(title)).subject,'One '+bad+' Two');
 }
});
test('filters control characters after decoding and keeps literal addresses',()=>{
 const name='=?UTF-8?Q?Test=E2=80=AE_Team?=';
 const row=inspect(message(encoded('A\u202eB\nC\u2069'),name+' <test@example.invalid>'));
 assert.equal(row.subject,'AB C');
 assert.equal(row.from,'Test Team <test@example.invalid>');
 const address='=?UTF-8?Q?user?=@example.invalid';
 assert.equal(inspect(message('Plain text',address)).from,address);
 assert.equal(inspect(message('')).subject,'(No subject)');
});
test('limits decoded labels without breaking emoji or dropping the sender address',()=>{
 const long=Array(7).fill(encoded('a'.repeat(30))).join(' ');
 const row=inspect(message(long+' '+encoded('123456789😀'),long+' '+long+' <test@example.invalid>'));
 assert.equal(row.subject,'a'.repeat(210)+'123456789');
 assert.ok(row.from.length<=220);
 assert.ok(row.from.endsWith(' <test@example.invalid>'));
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
 const result=await submit('fake',raw,'demo','source-of-spam');
 assert.deepEqual(result,{outcome:'submitted',label:'Submitted'});
});
for(const code of [208,400,401,403,429,500]){
 test('response '+code,async()=>{
  global.fetch=async()=>Response.json({status:code},{status:code});
  const r=await submit('fake',raw,'demo','source-of-spam');
  assert.equal(r.outcome,code===208?'submitted':code===500?'uncertain':'paused');
 });
}
test('unexpected or missing responses are never marked as sent',async()=>{
 for(const result of [async()=>new Response('<html>'),async()=>{throw Error()}]){
  global.fetch=result;
  assert.equal((await submit('fake',raw,'demo','source-of-spam')).outcome,'uncertain');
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
test('capture measures the 150 KB boundary in UTF-8 bytes',()=>{
 const exact=raw+'a'.repeat(150000-raw.length-4)+'😀';
 assert.equal(inspect(exact).bytes,150000);
 assert.equal(simulateSource({selection:exact}).raw,exact);
 assert.deepEqual(simulateSource({selection:exact+'a'}),{large:true});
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
   assert.equal(n,1);assert.equal(r.outcome,message==='unable to parse email content'?'rejected':'paused');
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
