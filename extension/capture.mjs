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

export function captureControls($,queueSource,notice){
  const button=$('capture'),label=$('captureLabel'),group=$('captureGroup');
  let timer,highlight,active=0;
  function reset(){
    clearTimeout(timer);
    highlight?.removeAttribute('data-capture');
    highlight=null;
    group.className='tool';
    label.textContent='Capture';
  }
  function feedback(text,tone,card){
    reset();
    label.textContent=text;
    group.className='tool '+tone;
    if(card){
      highlight=card;
      card.setAttribute('data-capture',tone);
    }
    if(tone!=='detecting')timer=setTimeout(reset,3000);
  }
  async function capture(tabId){
    active++;
    button.disabled=true;
    feedback('Detecting…','detecting');
    try{
      // Toolbar gestures already grant activeTab for this particular tab.
      const id=tabId??await activeSource();
      if(!Number.isInteger(id)){
        feedback('No source found','missing');
        return;
      }
      const result=(await chrome.scripting.executeScript({target:{tabId:id},func:visibleSource}))[0]?.result;
      if(result?.large){
        feedback('Too large','error');
        notice('This message exceeds 150 KB.','error');
        return;
      }
      if(!result?.raw){
        feedback('No source found','missing');
        notice(result?.headersOnly?'Only headers detected. Import the original .eml file to include the body.':
          'Open the full source in the active webmail tab, then try Capture or the toolbar icon again.');
        return;
      }
      const {card,duplicate}=queueSource(result.raw);
      feedback(duplicate?'✓ Already added':'✓ Added',duplicate?'duplicate':'added',card);
    }catch{
      feedback('Capture failed','error');
      notice('Capture failed. Reopen the message source and try the toolbar icon or Paste source.','error');
    }finally{
      button.disabled=--active>0;
    }
  }
  button.onclick=()=>{if(!active)return capture()};
  chrome.runtime.onMessage.addListener((msg,sender)=>{
    if(sender.id===chrome.runtime.id&&Number.isInteger(msg?.capture)&&msg.capture>0)void capture(msg.capture);
  });
  return {capture,reset};
}
