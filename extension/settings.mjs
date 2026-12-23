import {readKey,saveKey,forgetKey,IncompleteKeyMove} from './keys.mjs';
import {symbol} from './views.mjs';
import {timedDismiss} from './feedback.mjs';
import {validToken} from './core.mjs';

const moveError='Key storage may contain two copies. Select Forget Key and enter your key again.';

function bindTermsPreference(serviceId,{ok:termsCheckbox,termsInfo},run){
  const termsId=serviceId+'TermsAccepted';
  async function loadTerms(){
    termsCheckbox.checked=false;
    try{
      termsCheckbox.checked=(await chrome.storage.local.get(termsId))[termsId]===true;
    }catch{
      termsInfo.textContent='Could not read this preference. Check the terms again.';
    }
  }
  async function saveTerms(){
    try{
      if(termsCheckbox.checked)await chrome.storage.local.set({[termsId]:true});
      else await chrome.storage.local.remove(termsId);
      termsInfo.className='';
      termsInfo.textContent='';
    }catch{
      termsInfo.className='error';
      termsInfo.textContent='Could not save this change. Your choice only applies to this window.';
    }
  }
  termsCheckbox.onchange=()=>run(saveTerms);
  return loadTerms;
}

function keyFeedback({lookup,dismissKey},returnFocus){
  const dismiss=timedDismiss(dismissKey,returnFocus);
  function clearSuccessLater(field){
    field.prepend(symbol('statusCheck'));
    dismiss(3000,()=>{
      field.textContent='';
      field.className='';
    });
  }
  function resetLookup(){
    dismiss();
    lookup.className='';
    lookup.textContent='';
  }
  function showCheckResult(result){
    const success=result.ok===true;
    lookup.className=success?'ok':'error';
    lookup.textContent=result.label;
    if(!success)lookup.prepend(symbol('statusAlert'));
  }
  return {clearSuccessLater,resetLookup,showCheckResult,dismiss};
}

// Each controller owns only its service's settings. Keys are read on demand.
export function keyPanel({id:serviceId,access,check:checkKey},fields,run){
  const {key:keyInput,remember,keyInfo,ok:termsCheckbox,lookup,save,check:recheck,forget,keyText}=fields;
  let hasSavedKey=false,remembered=false,storageError=false,accessGranted=!access;
  // A service denial is independent of browser permissions and key storage.
  let authorizationDenied=false;
  const loadTerms=bindTermsPreference(serviceId,fields,run);
  const {clearSuccessLater,resetLookup,showCheckResult,dismiss}=keyFeedback(fields,()=>{
    (hasSavedKey?recheck:keyInput).focus({preventScroll:true});
  });

  function resetInput(clearFeedback=true){
    keyInput.value='';
    remember.checked=remembered;
    keyInput.placeholder=hasSavedKey?'Paste a new API key to replace the current key':'Paste your API key';
    if(clearFeedback)resetLookup();
    if(!storageError){
      if(hasSavedKey&&!accessGranted)showAccessHint();
      else keyInfo.textContent='';
    }
  }
  function updateKeyStatus(){
    if(storageError)keyText.textContent='Storage error';
    else if(authorizationDenied)keyText.textContent='Access denied. Check API or replace key.';
    else if(!hasSavedKey)keyText.textContent='Not configured';
    else keyText.textContent=remembered?'Saved on this device':'Saved for this session';
    keyText.className='keystate'+(hasSavedKey&&!storageError&&!authorizationDenied?' saved':'');
  }
  function update(busy){
    updateKeyStatus();
    const hasDraft=!!keyInput.value.trim();
    forget.hidden=!hasSavedKey&&!storageError;
    forget.disabled=busy||forget.hidden;
    recheck.hidden=!hasSavedKey||hasDraft;
    recheck.disabled=busy||recheck.hidden||storageError;
    save.hidden=!recheck.hidden;
    save.disabled=busy||!hasDraft||storageError;
    remember.disabled=busy||storageError;
    keyInput.disabled=termsCheckbox.disabled=busy;
  }
  // A confirmed batch can discover a missing key or revoked access. Reflect
  // that loss in readiness without resetting a draft or its feedback timer.
  function invalidate(reason){
    if(reason==='key'){
      hasSavedKey=false;
      remembered=false;
      authorizationDenied=false;
    }
    if(reason==='denied')authorizationDenied=true;
    if(reason==='access')accessGranted=false;
  }
  function ready(){return hasSavedKey&&termsCheckbox.checked&&accessGranted&&!authorizationDenied&&!storageError}
  function focus(){
    if(storageError)forget.focus();
    else if(!hasSavedKey)keyInput.focus();
    else if(!termsCheckbox.checked)termsCheckbox.focus();
    else recheck.focus();
  }
  function showAccessHint(){
    keyInfo.textContent='Allow '+new URL(access.origins[0]).hostname+' in your browser’s extension settings, then try again.';
  }
  async function checkAccess(){
    accessGranted=await chrome.permissions.contains(access).catch(()=>false);
    if(!accessGranted)showAccessHint();
    return accessGranted;
  }
  async function loadKey(){
    keyInfo.textContent='';
    try{
      const saved=await readKey(serviceId);
      hasSavedKey=!!saved.apiKey;
      remembered=saved.remember;
      storageError=false;
    }catch(error){
      hasSavedKey=remembered=false;
      storageError=true;
      keyInfo.textContent=error instanceof IncompleteKeyMove?moveError:'Could not read the stored key. Try Forget Key and enter it again.';
    }
    if(!hasSavedKey)authorizationDenied=false;
    if(access&&hasSavedKey)await checkAccess();
    resetInput();
  }
  async function init(){
    await loadKey();
    await loadTerms();
  }
  function draftChanged(){
    if(!storageError)keyInfo.textContent='';
    resetLookup();
    update(false);
  }
  function showStorageFailure(error,message){
    if(error instanceof IncompleteKeyMove){
      storageError=true;
      resetInput();
      keyInfo.textContent=moveError;
    }else if(!storageError)keyInfo.textContent=message;
  }
  async function changeStorage(){
    if(!hasSavedKey||remember.checked===remembered)return;
    // A replacement in the input has not been checked yet.
    try{
      const current=await readKey(serviceId);
      if(!current.apiKey){await loadKey();return}
      await saveKey(current.apiKey,remember.checked,serviceId);
      remembered=remember.checked;
      keyInfo.textContent='';
    }catch(error){
      remember.checked=remembered;
      showStorageFailure(error,'Could not change key storage. Check the key status and try again.');
    }
  }
  async function saveDraft(){
    const token=keyInput.value.trim();
    if(!token||storageError)return;
    resetLookup();
    if(!validToken(token)){
      keyInfo.textContent='Paste only the API key, without spaces or the Bearer prefix.';
      return;
    }
    const result=await validateKey(token);
    if(!result)return;
    if(result.ok!==true){
      keyInfo.textContent=hasSavedKey?'Your previous API key is unchanged.':'No API key was saved.';
      return;
    }
    await storeVerifiedKey(token);
  }
  async function storeVerifiedKey(token){
    try{
      await saveKey(token,remember.checked,serviceId);
      hasSavedKey=true;
      authorizationDenied=false;
      remembered=remember.checked;
      resetInput(false);
      clearSuccessLater(lookup);
    }catch(error){
      await loadKey();
      showStorageFailure(error,'Could not save this key. Check the key status and try again.');
    }
  }
  async function removeKey(){
    try{
      await forgetKey(serviceId);
      invalidate('key');
      storageError=false;
      resetInput();
      keyInfo.textContent='API key removed from this browser profile.';
      clearSuccessLater(keyInfo);
    }catch{
      await loadKey();
      storageError=true;
      keyInfo.textContent='Removal incomplete. Try Forget Key again.';
    }
  }
  async function validateKey(token){
    dismiss();
    if(access&&!await checkAccess())return;
    keyInfo.textContent='';
    lookup.className='';
    lookup.textContent='Checking API…';
    const result=await checkKey(token);
    showCheckResult(result);
    return result;
  }
  async function checkSavedKey(){
    if(!hasSavedKey||storageError||keyInput.value.trim())return;
    resetLookup();
    try{
      const {apiKey}=await readKey(serviceId);
      if(!apiKey){await loadKey();return}
      const result=await validateKey(apiKey);
      if(result?.authorizationDenied)invalidate('denied');
      if(result?.ok===true){
        authorizationDenied=false;
        clearSuccessLater(lookup);
      }
    }catch(error){
      if(error instanceof IncompleteKeyMove)return showStorageFailure(error);
      showCheckResult({ok:false,label:'Unable to verify the API key. No email sent.'});
    }
  }
  keyInput.oninput=draftChanged;
  remember.onchange=()=>run(changeStorage);
  save.onclick=()=>run(saveDraft);
  forget.onclick=()=>run(removeKey);
  recheck.onclick=()=>run(checkSavedKey);
  return {init,invalidate,ready,focus,resetInput,update,hasKey:()=>hasSavedKey};
}
