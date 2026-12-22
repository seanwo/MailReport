import {spamCopMaxUnits} from './limits.mjs';

// The review window owns each tab association. No stored messages, cookies or passwords.
const home = 'https://www.spamcop.net/';
const sites = [home, 'https://members.spamcop.net/'];
const access = {origins:sites.map(site => site+'*')};

// SpamCop's formval measures the normalized textarea value in JS string units.
export const tooLarge = raw => raw.replace(/\r\n?/g,'\n').length > spamCopMaxUnits;

// Executed in the isolated world of the top document. Keep self-contained.
// Probe without the source, then validate again on the same document before filling.
export function reportingPage(raw,maxUnits){
  const origin = location.origin;
  if(!['https://www.spamcop.net','https://members.spamcop.net'].includes(origin))return 'unknown';
  const logout = document.querySelector('#login input[type="submit"][value="Log Out"]');
  const forms = document.querySelectorAll('form[name="submitspam"]');
  if(!logout && !forms.length){
    const login = document.querySelector('input[type="password"], a[href*="action=loginform"]');
    return login ? 'login' : 'unknown';
  }
  if(!logout || forms.length!==1)return 'unknown';
  const form = forms[0];
  // SpamCop includes <input name="action">, which shadows form.action.
  const action = new URL(form.getAttribute('action') || '/',document.baseURI).href;
  if(form.getAttribute('method')?.toLowerCase()!=='post' ||
     !['https://www.spamcop.net/sc','https://members.spamcop.net/sc'].includes(action) ||
     !form.querySelector('input[type="submit"][value="Process Spam"]'))return 'unknown';
  const boxes = form.querySelectorAll('textarea');
  if([...boxes].some(box=>box.value!==''))return 'occupied';
  if(form.querySelector('[name="headers"],[name="outhouse"]'))return 'split';
  const box = boxes[0];
  if(boxes.length!==1 || box.name!=='spam' || box.disabled || box.readOnly ||
     !box.getClientRects().length || getComputedStyle(box).visibility!=='visible')return 'unknown';
  if(raw===undefined)return 'ready';
  const text = raw.replace(/\r\n?/g,'\n');
  const limit = form.getAttribute('onsubmit')?.match(/formval\(\s*(\d+)\s*\)/);
  if(!Number.isSafeInteger(maxUnits) || maxUnits<1 || text.length>maxUnits || (limit && text.length>Number(limit[1])) ||
     (box.maxLength>=0 && text.length>box.maxLength))return 'large';
  box.value = text;
  return box.value===text ? 'filled' : 'unknown';
}

function allowed(url){
  try{return sites.includes(new URL(url).origin+'/')}catch{return false}
}

// One controller per card. Only the first verified fill is armed, including across login.
export function spamCopTab(raw, render, api=chrome){
  let tabId, phase='idle', revision=0, running=false, disposed=false;
  const large=tooLarge(raw);
  function show(next, message){
    phase=next;
    const retry=next==='failed'||next==='occupied';
    const hasTab=tabId!==undefined;
    if(!disposed)render({
      hasTab,retry,
      label: retry ? 'Retry SpamCop' :
        hasTab ? 'View SpamCop' : 'Prepare SpamCop',
      message, phase, disabled:next==='large' || (next==='opening' && !hasTab)
    });
  }
  function detach(){
    revision++;
    if(tabId!==undefined){
      api.tabs.onUpdated.removeListener(updated);
      api.tabs.onRemoved.removeListener(removed);
      tabId=undefined;
    }
  }
  function reset(){
    detach();
    if(large)show('large','Message exceeds SpamCop’s size limit');
    else show('idle','Optional');
  }
  function removed(id){if(id===tabId)reset()}
  function updated(id,change,tab){
    if(id!==tabId)return;
    if(change.status==='loading')revision++;
    if(change.status!=='complete')return;
    if(!allowed(tab.url)){reset();return}
    if(['opening','login','split'].includes(phase))void check(tab);
  }
  async function check(tab){
    if(disposed || tab.id!==tabId || tab.status!=='complete' || tab.pendingUrl)return;
    if(!allowed(tab.url)){reset();return}
    const token=++revision;
    try{
      const [probe]=await api.scripting.executeScript({target:{tabId},func:reportingPage});
      if(token!==revision)return;
      let state=probe?.result;
      if(state==='ready' && probe.documentId && probe.frameId===0){
        const [write]=await api.scripting.executeScript({
          target:{tabId,documentIds:[probe.documentId]},func:reportingPage,args:[raw,spamCopMaxUnits]
        });
        if(token!==revision)return;
        state=write?.result;
      }
      switch(state){
        case 'filled': return show('filled','Form ready for review');
        case 'login': return show('login','Waiting for sign-in');
        case 'split': return show('split','Select the all-in-one form in SpamCop');
        case 'occupied': return show('occupied','The form already contains text');
        case 'large': return show('large','Message exceeds SpamCop’s size limit');
        default: show('failed','SpamCop form unavailable');
      }
    }catch{
      if(token===revision)show('failed','SpamCop form unavailable');
    }
  }
  async function open(){
    if(disposed || running || phase==='large')return;
    running=true;
    const token=revision;
    try{
      if(tabId!==undefined){
        const id=tabId;
        const tab=await api.tabs.get(id);
        if(disposed || tabId!==id)return;
        if(tab.status==='complete' && !allowed(tab.url)){reset();return}
        await api.tabs.update(id,{active:true});
        await api.windows.update(tab.windowId,{focused:true});
        if(disposed || tabId!==id)return;
        // Only an explicit retry can re-arm a failed check. View only focuses the tab.
        if(phase==='failed' || phase==='occupied'){
          show('opening','Checking form…');
          await check(await api.tabs.get(id));
        }
        return;
      }
      show('opening','Opening…');
      // Check for restricted site access before opening a tab.
      const granted=await api.permissions.contains(access);
      if(disposed || token!==revision)return;
      if(!granted){show('failed','Check SpamCop site access in your browser');return}
      // The extension itself is a popup. Open in a regular browsing window.
      const win=await api.windows.getLastFocused({windowTypes:['normal']}).catch(()=>null);
      if(disposed)return;
      let tab;
      if(win && win.type==='normal' && !win.incognito){
        tab=await api.tabs.create({windowId:win.id,url:home,active:true});
      }else{
        const created=await api.windows.create({url:home,type:'normal',focused:true});
        tab=created.tabs?.[0] ?? (await api.tabs.query({windowId:created.id,active:true}))[0];
      }
      if(disposed)return;
      if(!Number.isInteger(tab?.id))throw Error();
      tabId=tab.id;
      api.tabs.onUpdated.addListener(updated);
      api.tabs.onRemoved.addListener(removed);
      show('opening','Opening…');
      void api.windows.update(tab.windowId,{focused:true}).catch(()=>{});
      // Catch completion before listener registration, without racing the event.
      const initial=revision;
      const current=await api.tabs.get(tab.id);
      if(!disposed && initial===revision)await check(current);
    }catch{
      if(disposed || token!==revision)return;
      if(phase==='filled'){show('filled','Unable to switch to the SpamCop tab');return}
      show('failed','Unable to open SpamCop');
    }finally{running=false}
  }
  reset();
  return {open,dispose(){disposed=true;detach()}};
}
