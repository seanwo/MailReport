import {readKey,saveKey,forgetKey} from './keys.mjs';
import {checkApi} from './core.mjs';
import {checkOrg,orgAccess} from './spamorg.mjs';

// Each controller owns only its service's settings. Keys are read on demand.
export function keyPanel(service,run,refresh){
  const org=service==='spamorg';
  const el=name=>document.getElementById(org?'org'+name[0].toUpperCase()+name.slice(1):name);
  const key=el('key'),remember=el('remember'),info=el('keyInfo'),ok=el('ok');
  const termsId=service+'TermsAccepted';
  const lookup=el('lookup');
  let present=false,persistent=false,storageError=false,allowed=!org;

  function resetLookup(){
    lookup.className='';
    lookup.textContent=org?'Check the key with an empty request. No email is sent.':'Check email categories without sending mail.';
  }
  function resetInput(){
    key.value='';
    remember.checked=persistent;
    key.placeholder=present?'Blank keeps current key':'Paste your key here';
  }
  function update(busy){
    el('keyText').textContent=present?(persistent?'Key saved':'Key in session'):'Not configured';
    el('keyText').className='keystate'+(present?' saved':'');
    el('forget').disabled=busy||(!present&&!storageError);
    el('check').disabled=busy||(!present&&!key.value.trim());
    for(const item of [key,remember,ok,el('save')])item.disabled=busy;
  }
  function ready(){return present&&ok.checked&&allowed&&!storageError}
  function focus(){
    if(!present)key.focus();
    else if(!ok.checked)ok.focus();
    else el('check').focus();
  }
  async function load(){
    try{
      const saved=await readKey(service);
      present=!!saved.apiKey;
      persistent=saved.remember;
      storageError=false;
    }catch{
      present=persistent=false;
      storageError=true;
      info.textContent='Could not read the stored key. Try Forget key and enter it again.';
    }
    if(org&&present){
      allowed=await chrome.permissions.contains(orgAccess).catch(()=>false);
      if(!allowed)info.textContent='Use Check API to allow access to api.spam.org.';
    }
    resetInput();
    resetLookup();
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
      note.textContent=ok.checked?'Remembered in this browser profile.':'Acceptance cleared.';
    }catch{
      note.className='error';
      note.textContent='Could not save this change. Your choice only applies to this window.';
    }
  });
  key.oninput=()=>{resetLookup();refresh()};
  async function getInput(){
    const input=key.value.trim();
    if((!input&&!present)||(input&&!/^[!-~]+$/.test(input))){
      info.textContent='Paste only the token, without spaces or Bearer.';
      return;
    }
    if(org){
      allowed=await chrome.permissions.request(orgAccess).catch(()=>false);
      if(!allowed){
        info.textContent='Site access denied. Allow api.spam.org to use Spam.org.';
        return;
      }
    }
    info.textContent='';
    return input||(await readKey(service)).apiKey;
  }
  el('save').onclick=()=>run(async()=>{
    try{
      const token=await getInput();
      if(!token)return;
      const saveLocally=remember.checked;
      await saveKey(token,saveLocally,service);
      present=true;
      storageError=false;
      persistent=saveLocally;
      resetInput();
      resetLookup();
      info.textContent=persistent?'Key saved in this browser profile.':'Key available for this session only.';
    }catch{
      await load();
      info.textContent='Could not save this change. Check the key status and try again.';
    }
  });
  el('forget').onclick=()=>run(async()=>{
    try{
      await forgetKey(service);
      present=persistent=storageError=false;
      resetInput();
      resetLookup();
      info.textContent='Key removed from this profile.';
    }catch{
      await load();
      storageError=true;
      info.textContent='Removal incomplete. Try Forget key again.';
    }
  });
  async function check(token){
    lookup.className='';
    lookup.textContent='Checking API…';
    const result=await (org?checkOrg(token):checkApi(token));
    lookup.className=result.category||result.ok?'ok':'error';
    lookup.textContent=result.category?'✓ Connected · Category: '+result.category:result.label;
    return result;
  }
  el('check').onclick=()=>run(async()=>{
    resetLookup();
    try{
      const token=await getInput();
      if(!token)return;
      await check(token);
      if(key.value.trim())info.textContent='Checked the entered key. Select Use key to apply it.';
    }catch{
      lookup.className='error';
      lookup.textContent='Could not check the key. No email sent.';
    }
  });
  return {init,load,ready,focus,resetInput,update,check,hasKey:()=>present};
}
