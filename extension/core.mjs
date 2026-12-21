export const requestTimeout=30000;
export const validToken=key=>!!key&&/^[!-~]+$/.test(key);
const MAX=150000;

// Decode RFC 2047 words only for the review card. Keep the original for every service.
function decodeWord(charset, encoding, text){
  try{
    let bytes;
    if(encoding.toUpperCase()==='B'){
      bytes=atob(text);
    }else{
      if(/[^\x21-\x7e]|=(?![a-f\d]{2})/i.test(text))return null;
      bytes=text.replace(/_/g,' ').replace(/=([a-f\d]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
    }
    return new TextDecoder(charset,{fatal:true}).decode(Uint8Array.from(bytes,c=>c.charCodeAt(0)));
  }catch{
    // Unknown charset, invalid Base64 or invalid bytes. Leave this word readable as supplied.
    return null;
  }
}

function decodeWords(value){
  const words=/=\?([a-z0-9._-]{1,64})(?:\*[a-z0-9-]*)?\?([bq])\?([^?\s]+)\?=/gi;
  let result='', end=0, previousDecoded=false;
  for(const match of value.matchAll(words)){
    const [original,charset,encoding,text]=match;
    const decoded=decodeWord(charset,encoding,text);
    const gap=value.slice(end,match.index);
    // Only whitespace between two successfully decoded words is ignored.
    if(!previousDecoded || decoded===null || /[^ \t]/.test(gap))result+=gap;
    result+=decoded ?? original;
    previousDecoded=decoded!==null;
    end=match.index+original.length;
  }
  return result+value.slice(end);
}

function displayHeader(value, sender=false){
  // Leave the mailbox literal and reserve space for it even with a long display name.
  const bracket=sender ? value.indexOf('<') : -1;
  const address=bracket<0 ? '' : value.slice(bracket);
  const name=bracket<0 ? value : value.slice(0,bracket);
  const clean=s=>s.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g,' ')
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim();
  const label=clean(sender && bracket<0 && name.includes('@') ? name : decodeWords(name));
  const mailbox=clean(address);
  const limit=mailbox ? Math.max(0,219-mailbox.length) : 220;
  const short=label.slice(0,limit).replace(/[\ud800-\udbff]$/,'').trimEnd();
  return [short,mailbox.slice(0,220)].filter(Boolean).join(' ');
}

export function inspect(raw){
  const bytes=new TextEncoder().encode(raw).length;
  if(bytes>MAX) throw Error('This message exceeds the 150 KB limit. No data was sent. Mail Report requires the complete original email and cannot truncate it.');
  const [head,...body]=raw.split(/\r?\n\r?\n/);
  if(!body.join('').trim() || !/^from:[ \t]*\S/im.test(head) ||
     !/^(received|date|message-id|return-path):/im.test(head) ||
     !/^[\w-]+:/.test(head) || raw.includes('\0'))
    throw Error('Full email source required.');
  const unfolded=head.replace(/\r?\n[ \t]+/g,' ');
  const from=displayHeader(unfolded.match(/^from:(.*)$/im)?.[1]||'',true);
  const subject=displayHeader(unfolded.match(/^subject:(.*)$/im)?.[1]||'')||'(No subject)';
  return {raw,bytes,from,subject,attachment:/^content-disposition:\s*attachment/im.test(raw)};
}
export async function readFile(f){
  if(!/\.eml$/i.test(f.name)) throw Error('Choose a .eml message, not .msg or other files.');
  if(f.size>MAX)throw Error('Larger than 150 KB. Skipped without truncating.');
  let bytes;
  try{bytes=await f.arrayBuffer()}
  catch{throw Error('Could not read this file.')}
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
  catch{throw Error('Unsupported text encoding. Try the original source view.')}
}
// Called by chrome.scripting in an isolated world. No mailbox APIs, cookies or network.
export function visibleSource(){
  // Self-contained for chrome.scripting.executeScript. Never scan the mailbox.
  const gmail=location.origin==='https://mail.google.com';
  const outlook=['https://outlook.live.com','https://outlook.office.com','https://outlook.office365.com'].includes(location.origin);
  if(!gmail&&!outlook)return {};
  const original=gmail&&new URLSearchParams(location.search).get('view')==='om';
  let headersOnly=false, tooLarge=false;
  function candidate(value){
    if(typeof value!=='string')return;
    const text=value.replace(/^(?:[ \t]*\r?\n)+/,'');
    if(!/^[\w-]+:/.test(text))return;
    const separator=/\r?\n\r?\n/.exec(text);
    const head=separator?text.slice(0,separator.index):text;
    if(!/^(received|message-id|date|return-path):/im.test(head))return;
    if(!/^from:[ \t]*\S/im.test(head)||!separator||!text.slice(separator.index).trim()){
      headersOnly=true;return;
    }
    if(text.length>150000||new TextEncoder().encode(text).length>150000){tooLarge=true;return}
    return {raw:text};
  }
  // A deliberate selection works even when a provider changes the source UI.
  const focused=document.activeElement;
  const selected=focused?.tagName==='TEXTAREA'&&focused.selectionEnd>focused.selectionStart
    ? focused.value.slice(focused.selectionStart,focused.selectionEnd)
    : document.getSelection?.()?.toString();
  const picked=candidate(selected);
  const failure=()=>tooLarge?{large:true}:headersOnly?{headersOnly:true}:{};
  if(picked||headersOnly||tooLarge)return picked||failure();
  if(!original&&!outlook)return {};
  function read(node){
    if(!node.getClientRects().length)return;
    if(node.tagName==='TEXTAREA')return candidate(node.value);
    // innerText preserves rendered line breaks from <br> and block elements.
    if(node.childElementCount)return candidate(node.innerText)||candidate(node.textContent);
    return candidate(node.textContent);
  }
  const selectors=original?'#raw_message_text,pre,textarea':
    ':is([role="dialog"],[aria-modal="true"],dialog) :is(pre,textarea,[role="textbox"],code)';
  for(const node of document.querySelectorAll(selectors)){
    const found=read(node);
    if(found)return found;
  }
  if(outlook){
    // Some Outlook builds put raw text in a scrolling div inside a modal.
    for(const dialog of document.querySelectorAll('[role="dialog"],[aria-modal="true"],dialog')){
      if(!dialog.getClientRects().length||dialog.querySelector?.('[contenteditable="true"]'))continue;
      const nodes=dialog.querySelectorAll?.('div,section')||[];
      for(const node of nodes){
        if(node.parentElement?.closest('pre,textarea,code,[role="textbox"]'))continue;
        if(!/^[\s]*[\w-]+:/.test(node.textContent||''))continue;
        const found=read(node);
        if(found)return found;
      }
      for(const frame of dialog.querySelectorAll?.('iframe')||[]){
        if(!frame.getClientRects().length)continue;
        const body=frame.contentDocument?.body;
        if(body){const found=read(body);if(found)return found}
      }
    }
  }
  return failure();
}
