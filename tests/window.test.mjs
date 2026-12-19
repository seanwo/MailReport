import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('dry run of session key, queue, duplicate, consent, submission and clearing with simulated UI',async()=>{
 const html=fs.readFileSync(new URL('../extension/report.html',import.meta.url),'utf8');
 class Element{
  value='';checked=false;classList={toggle(){}};children=[];
  append(el){this.children.push(el)}
  replaceChildren(){this.children=[]}
 }
 const els={};
 for(const [,id] of html.matchAll(/id="(\w+)"/g))els[id]=new Element();
 global.document={getElementById:k=>els[k],createElement:()=>new Element(),querySelectorAll:()=>[]};
 global.history={replaceState(){}};global.location={hash:'',pathname:'/report.html'};
 const session={};
 global.chrome={runtime:{onMessage:{addListener(){}}},storage:{session:{set:k=>Object.assign(session,k),get:()=>session,remove:k=>delete session[k]}}};
 let requests=0,checks=0,denied=false;
 global.fetch=async(url,opts)=>{
  if(url.endsWith('/lookup/threats-types')){
   checks++;assert.equal(opts.body,undefined);
   if(denied)return Response.json({status:401},{status:401});
   return Response.json([{type:'email',code:'spam'}]);
  }
  requests++;assert.equal(JSON.parse(opts.body).threat_type,'spam');
  return Response.json({id:'receipt'});
 };
 await import('../extension/report.mjs');
 els.key.value='demo';await els.save.onclick();assert.equal(els.key.value,'');
 await els.check.onclick();assert.equal(checks,1);assert.equal(requests,0);
 assert.match(els.lookup.textContent,/category: spam/);
 const raw='From: spam@example.invalid\nDate: 1 Jan 2025\nSubject: demo\n\nSample';
 els.reason.value='spam';
 for(let n=0;n<2;n++){els.paste.value=raw;els.add.onclick()}
 assert.equal(els.list.children.length,1);
 assert.equal(els.send.disabled,true);
 els.ok.checked=true;els.ok.onchange();assert.equal(els.send.disabled,false);
 global.confirm=()=>false;await els.send.onclick();assert.equal(requests,0);
 global.confirm=()=>true;denied=true;await els.send.onclick();assert.equal(requests,0);
 assert.match(els.notice.textContent,/No email sent/);
 denied=false;els.ok.checked=true;els.ok.onchange();
 await els.send.onclick();assert.equal(requests,1);
 assert.equal(els.send.disabled,true);assert.equal(els.ok.checked,false);
 els.clear.onclick();await els.forget.onclick();assert.deepEqual(session,{});
 const event={clipboardData:{getData:()=>raw},preventDefault(){},target:{closest:()=>true}};
 document.onpaste(event);
 assert.equal(els.list.children.length,0);
 event.target.closest=()=>false;
 document.onpaste(event);
 assert.equal(els.list.children.length,1);
 assert.equal(requests,1);
 els.clear.onclick();
 assert.equal(els.list.children.length,0);
});
