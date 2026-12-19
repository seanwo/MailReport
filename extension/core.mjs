export const MAX=150000;
const api='https://submit.spamhaus.org/portal/api/v1/';
export function inspect(raw){
  const bytes=new TextEncoder().encode(raw).length;
  if(bytes>MAX) throw Error('Over 150 KB. No data sent. Consider reporting just the suspicious domain in the portal.');
  const [head,...body]=raw.split(/\r?\n\r?\n/);
  if(!body.join('').trim() || !/^from:[ \t]*\S/im.test(head) ||
     !/^(received|date|message-id|return-path):/im.test(head) ||
     !/^[\w-]+:/.test(head) || raw.includes('\0'))
    throw Error('Need the full source, including From, routing or date headers, a blank line and body. Try a downloaded .eml file.');
  const header=k=>(head.replace(/\r?\n[ \t]+/g,' ').match(new RegExp('^'+k+':(.*)$','im'))?.[1]||'').trim().replace(/[\u202a-\u202e\u2066-\u2069]/g,'').slice(0,220);
  return {raw,bytes,from:header('From'),subject:header('Subject')||'(No subject)',attachment:/^content-disposition:\s*attachment/im.test(raw)};
}
export async function readFile(f){
  if(!/\.eml$/i.test(f.name)) throw Error('Choose a .eml message, not .msg or other files.');
  if(f.size>MAX)throw Error('Larger than 150 KB. Skipped without truncating.');
  const bytes=await f.arrayBuffer();
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
  catch{throw Error('Unsupported text encoding. Try the original source view.')}
}
// Called by chrome.scripting in an isolated world. No mailbox APIs, cookies or network.
export function visibleSource(){
  let nodes=[];
  if(location.origin==='https://mail.google.com' && new URLSearchParams(location.search).get('view')==='om'){
    nodes=document.querySelectorAll('pre,textarea,#raw_message_text');
  }else if(['https://outlook.live.com','https://outlook.office.com','https://outlook.office365.com'].includes(location.origin)){
    nodes=document.querySelectorAll('[role="dialog"] pre,[role="dialog"] textarea,[role="dialog"] [role="textbox"],dialog pre,dialog textarea');
  }
  for(const node of nodes){
    if(!node.getClientRects().length)continue;
    const raw=node.value||node.textContent||'';
    if(/^from:/im.test(raw)&&/^(date|message-id|received):/im.test(raw)){
      if(raw.length>150000)return {large:true};
      return {raw};
    }
  }
  return {};
}
export async function submit(key, raw, reason){
  inspect(raw);
  if(!reason.trim()||reason.length>3999) throw Error('Check your reason.');
  const payload={threat_type:'source-of-spam',reason:reason.trim(),source:{object:raw}};
  let r,data;
  try{
    r=await fetch(api+'submissions/add/email',{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});
    data=await r.json().catch(()=>null);
  }catch{return {stop:true,label:'Delivery uncertain. Check Spamhaus history before retrying.'}}
  const code=r.ok ? Number(data?.status)||r.status : r.status;
  if(code===208)return {done:true,label:'Already reported'};
  if(code===200 && r.ok && typeof data?.id==='string' && data.id)return {done:true,label:'Submitted',id:data.id};
  if(code===400||code===422)return {label:'Rejected. Check the source and reason.'};
  if(code===413)return {label:'Too large for Spamhaus.'};
  if(code===401||code===403)return {stop:true,label:'Access denied. Check your API key and account.'};
  if(code===429)return {stop:true,label:'Rate limited. Wait before retrying.'};
  return {stop:true,label:'Unconfirmed (HTTP '+r.status+'). Check Spamhaus history before retrying.'};
}
