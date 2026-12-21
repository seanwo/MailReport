import {visibleSource} from './core.mjs';

const webmail = [
  'https://mail.google.com', 'https://outlook.live.com',
  'https://outlook.office.com', 'https://outlook.office365.com'
];

async function activeSource(){
  // The focused window at click time is the review popup. Exclude popups.
  const win=await chrome.windows.getLastFocused({windowTypes:['normal']});
  if(win?.type!=='normal'||!Number.isInteger(win.id))return;
  const [tab]=await chrome.tabs.query({active:true,windowId:win.id});
  if(Number.isInteger(tab?.id)&&tab.id>=0&&!tab.discarded&&tab.url&&
    webmail.includes(new URL(tab.url).origin))return tab.id;
}

export function captureControls($,acquire,showError){
  const button=$('capture'),label=$('captureLabel'),group=$('captureGroup');
  let active=0;
  function detecting(){
    button.disabled=active>0;
    group.className=active?'tool detecting':'tool';
    label.textContent=active?'Detecting…':'Capture';
  }
  async function capture(tabId){
    active++;
    detecting();
    try{
      // Toolbar gestures already grant activeTab for this particular tab.
      const id=tabId??await activeSource();
      if(!Number.isInteger(id)){
        showError('No source found. Open the original in webmail and click the Mail Report toolbar icon.');
        return;
      }
      const result=(await chrome.scripting.executeScript({target:{tabId:id},func:visibleSource}))[0]?.result;
      if(result?.large)showError('This message exceeds the 150 KB limit.');
      else if(result?.headersOnly)showError('Only headers detected. Import the original .eml file to include the body.');
      else if(!result?.raw)showError('No source found. Open the full source in the active webmail tab and try again.');
      else acquire(result.raw);
    }catch{
      showError('Capture failed. Reopen the message source and try the toolbar icon or Paste source.');
    }finally{
      active--;
      detecting();
    }
  }
  button.onclick=()=>{if(!active)return capture()};
  chrome.runtime.onMessage.addListener((msg,sender)=>{
    if(sender.id===chrome.runtime.id&&Number.isInteger(msg?.capture)&&msg.capture>0)void capture(msg.capture);
  });
  return {capture};
}
