import {readKey,saveKey,forgetKey,IncompleteKeyMove} from './keys.mjs';
import {symbol} from './views.mjs';
import {timedDismiss} from './feedback.mjs';
import {checkHaus} from './spamhaus.mjs';
import {validToken} from './core.mjs';
import {checkOrg,orgAccess} from './spamorg.mjs';

const moveError='Key storage may contain two copies. Select Forget Key and enter your key again.';

// Each controller owns only its service's settings. Keys are read on demand.
export function keyPanel(service,run){
  const org=service==='spamorg';
  const el=name=>document.getElementById(org?'org'+name[0].toUpperCase()+name.slice(1):name);
  const key=el('key'),remember=el('remember'),info=el('keyInfo'),ok=el('ok');
  const termsId=service+'TermsAccepted';
  const lookup=el('lookup'),save=el('save'),recheck=el('check'),forget=el('forget');
  let present=false,persistent=false,storageError=false,allowed=!org;

  const dismiss=timedDismiss(el('dismissKey'),()=>(present?recheck:key).focus({preventScroll:true}));
  function clearSuccessLater(field){
    field.prepend(symbol('statusCheck'));
    const message=field.textContent;
    dismiss(3000,()=>{
      if(field.textContent!==message)return;
      field.textContent='';
      field.className='';
    });
  }
  function resetLookup(){
    dismiss();
    lookup.className='';
    lookup.textContent='';
  }
  function resetInput(clearFeedback=true){
    key.value='';
    remember.checked=persistent;
    key.placeholder=present?'Paste a new API key to replace the current key':'Paste your API key';
    if(clearFeedback)resetLookup();
    if(!storageError&&(allowed||!present))info.textContent='';
  }
  function update(busy){
    const entered=!!key.value.trim();
    el('keyText').textContent=storageError?'Storage error':present?(persistent?'Saved on this device':'Saved for this session'):'Not configured';
    el('keyText').className='keystate'+(present&&!storageError?' saved':'');
    forget.hidden=!present&&!storageError;
    forget.disabled=busy||forget.hidden;
    recheck.hidden=!present||entered;
    recheck.disabled=busy||recheck.hidden||storageError;
    save.hidden=!recheck.hidden;
    save.disabled=busy||!entered||storageError;
    remember.disabled=busy||storageError;
    key.disabled=ok.disabled=busy;
  }
  function ready(){return present&&ok.checked&&allowed&&!storageError}
  function focus(){
    if(storageError)forget.focus();
    else if(!present)key.focus();
    else if(!ok.checked)ok.focus();
    else recheck.focus();
  }
  async function checkAccess(){
    allowed=await chrome.permissions.contains(orgAccess).catch(()=>false);
    if(!allowed)info.textContent='Allow api.spam.org in your browser’s extension settings, then try again.';
    return allowed;
  }
  async function load(){
    info.textContent='';
    try{
      const saved=await readKey(service);
      present=!!saved.apiKey;
      persistent=saved.remember;
      storageError=false;
    }catch(error){
      present=persistent=false;
      storageError=true;
      info.textContent=error instanceof IncompleteKeyMove?moveError:'Could not read the stored key. Try Forget Key and enter it again.';
    }
    if(org&&present)await checkAccess();
    resetInput();
  }
  async function init(){
    await load();
    ok.checked=false;
    try{
      ok.checked=(await chrome.storage.local.get(termsId))[termsId]===true;
    }catch{
      el('termsInfo').textContent='Could not read this preference. Check the terms again.';
    }
  }
  ok.onchange=()=>run(async()=>{
    const note=el('termsInfo');
    try{
      if(ok.checked)await chrome.storage.local.set({[termsId]:true});
      else await chrome.storage.local.remove(termsId);
      note.className='';
      note.textContent='';
    }catch{
      note.className='error';
      note.textContent='Could not save this change. Your choice only applies to this window.';
    }
  });
  key.oninput=()=>{
    if(!storageError)info.textContent='';
    resetLookup();
    update(false);
  };
  function storageFailure(error,message){
    if(error instanceof IncompleteKeyMove){
      storageError=true;
      resetInput();
      info.textContent=moveError;
    }else if(!storageError)info.textContent=message;
  }
  remember.onchange=()=>run(async()=>{
    if(!present||remember.checked===persistent)return;
    // A replacement in the input has not been checked yet.
    try{
      const current=await readKey(service);
      if(!current.apiKey){await load();return}
      await saveKey(current.apiKey,remember.checked,service);
      persistent=remember.checked;
      info.textContent='';
    }catch(error){
      remember.checked=persistent;
      storageFailure(error,'Could not change key storage. Check the key status and try again.');
    }
  });
  save.onclick=()=>run(async()=>{
    const token=key.value.trim();
    if(!token||storageError)return;
    resetLookup();
    if(!validToken(token)){
      info.textContent='Paste only the API key, without spaces or the Bearer prefix.';
      return;
    }
    const result=await check(token);
    if(!result)return;
    if(!result.category&&!result.ok){
      info.textContent=present?'Your previous API key is unchanged.':'No API key was saved.';
      return;
    }
    try{
      await saveKey(token,remember.checked,service);
      present=true;
      persistent=remember.checked;
      resetInput(false);
      clearSuccessLater(lookup);
    }catch(error){
      await load();
      storageFailure(error,'Could not save this key. Check the key status and try again.');
    }
  });
  forget.onclick=()=>run(async()=>{
    try{
      await forgetKey(service);
      present=persistent=storageError=false;
      resetInput();
      info.textContent='API key removed from this browser profile.';
      clearSuccessLater(info);
    }catch{
      await load();
      storageError=true;
      info.textContent='Removal incomplete. Try Forget Key again.';
    }
  });
  async function check(token){
    if(org&&!await checkAccess())return;
    info.textContent='';
    lookup.className='';
    lookup.textContent='Checking API…';
    const result=await (org?checkOrg(token):checkHaus(token));
    lookup.className=result.category||result.ok?'ok':'error';
    lookup.textContent=result.category?'Connected to Spamhaus':result.label;
    if(lookup.className==='error')lookup.prepend(symbol('statusAlert'));
    return result;
  }
  recheck.onclick=()=>run(async()=>{
    if(!present||storageError||key.value.trim())return;
    resetLookup();
    try{
      const {apiKey}=await readKey(service);
      if(!apiKey){await load();return}
      const result=await check(apiKey);
      if(result?.category||result?.ok)clearSuccessLater(lookup);
    }catch(error){
      if(error instanceof IncompleteKeyMove)return storageFailure(error);
      lookup.className='error';
      lookup.textContent='Unable to verify the API key. No email sent.';
      lookup.prepend(symbol('statusAlert'));
    }
  });
  return {init,load,ready,focus,resetInput,update,check,hasKey:()=>present};
}
