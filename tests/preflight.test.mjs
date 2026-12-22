import test from 'node:test';
import assert from 'node:assert/strict';
import {sendBatch} from '../extension/delivery.mjs';
import {createRow,findDuplicate,plan} from '../extension/queue.mjs';
import {setupStorage} from './helpers/storage-mock.mjs';

test('a confirmed batch validates and delivers without a document or Settings controller',async t=>{
  const {session}=setupStorage();
  session.apiKey='synthetic-key';
  const row=createRow('From: sender@example.invalid\nDate: 1 Jan 2026\n\nSynthetic message','paste');
  const calls=[];
  t.mock.method(global,'fetch',async(url,options)=>{
    calls.push([url,options.headers.Authorization,options.body]);
    if(url.endsWith('/lookup/threats-types'))return Response.json([{type:'email',code:'spam'}]);
    return Response.json({id:'synthetic-receipt'});
  });
  const result=await sendBatch(plan([row],false),{
    start(){calls.push('start')}
  });
  assert.deepEqual(result,{issues:[]});
  assert.equal(row.reports.haus,'submitted');
  assert.equal(calls.length,3);
  assert.equal(calls[0],'start');
  assert.deepEqual(calls[1],['https://submit.spamhaus.org/portal/api/v1/lookup/threats-types','Bearer synthetic-key',undefined]);
  assert.equal(calls[2][0],'https://submit.spamhaus.org/portal/api/v1/submissions/add/email');
  assert.equal(calls[2][1],'Bearer synthetic-key');
  assert.equal(JSON.parse(calls[2][2]).source.object,row.raw);
});

test('a queue entry preserves the original and retries only the failed service without any UI',async t=>{
  const {session}=setupStorage();
  session.apiKey='synthetic-primary';
  session.spamorgApiKey='synthetic-secondary';
  chrome.permissions={contains:async()=>true};
  const raw='From: sender@example.invalid\r\nDate: 1 Jan 2026\r\nSubject: Local example\r\n\r\nSynthetic content for a two-service test.';
  const row=createRow(raw,'capture');
  assert.ok(Object.isFrozen(row));
  assert.throws(()=>{row.raw='replacement'},TypeError);
  row.reports.org='pending';
  const calls=[];
  t.mock.method(global,'fetch',async(url,opts)=>{
    if(url.endsWith('/lookup/threats-types'))return Response.json([{type:'email',code:'spam'}]);
    if(url.endsWith('/add/email')){
      calls.push(['primary',JSON.parse(opts.body).source.object]);
      return Response.json({id:'receipt'});
    }
    calls.push(['secondary',opts.body]);
    if(calls.length===2)return Response.json({},{status:400});
    return Response.json({success:true,results:{duplicate:false,report_id:'receipt',hash:'hash'}});
  });
  await sendBatch(plan([row],true));
  assert.equal(row.reports.haus,'submitted');
  assert.equal(row.reports.org,'failed');
  assert.equal(row.reports.results.org.outcome,'rejected');
  const duplicate=findDuplicate([row],raw.replaceAll('\r\n','\n'),'paste');
  assert.equal(duplicate,row);
  duplicate.inputs.add('paste');
  await sendBatch(plan([row],true));
  assert.equal(row.reports.org,'submitted');
  assert.equal(row.reports.inFlight,null);
  assert.deepEqual(calls,[['primary',raw],['secondary',raw],['secondary',raw]]);
  assert.deepEqual(structuredClone(row),row);
});
