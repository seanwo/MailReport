import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,readFile,submit,visibleSource} from '../extension/core.mjs';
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
 assert.equal((await submit('fake',raw,'demo')).done,true);
});
for(const code of [208,400,401,403,429,500]){
 test('response '+code,async()=>{
  global.fetch=async()=>Response.json({status:code},{status:code});
  const r=await submit('fake',raw,'demo');
  assert.equal(!!r.done,code===208);
  assert.equal(!!r.stop,![208,400].includes(code));
 });
}
test('unexpected or missing responses are never marked as sent',async()=>{
 for(const result of [async()=>new Response('<html>'),async()=>{throw Error()}]){
  global.fetch=result;
  assert.equal((await submit('fake',raw,'demo')).stop,true);
 }
});
