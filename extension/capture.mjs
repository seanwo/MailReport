import {capturePatterns,sizeLimitError} from './core.mjs';
import {messageMaxBytes} from './limits.mjs';
import {webmailAccess} from './webmail-access.mjs';
import {visibleSource,webmailTarget} from './webmail.mjs';

async function sourceTab(tabId){
  if(tabId!=null)return chrome.tabs.get(tabId);
  // The focused window at click time is the review popup. Exclude popups.
  const browserWindow=await chrome.windows.getLastFocused({windowTypes:['normal']});
  if(browserWindow?.type!=='normal'||!Number.isInteger(browserWindow.id))return;
  const [tab]=await chrome.tabs.query({active:true,windowId:browserWindow.id});
  return tab;
}

export function captureControls($,acquire,messages,ui){
  const {acquisitionError:showError,acquisitionHint:showHint}=messages;
  const {chooseProvider,hasProvider}=webmailAccess($,ui,messages,capture);
  const button=$('capture'),label=$('captureLabel'),group=$('captureGroup');
  let active=0;
  function detecting(){
    button.disabled=active>0;
    group.className=active?'tool detecting':'tool';
    label.textContent=active?'Detecting…':'Capture';
  }
  async function capture(tabId,retry){
    if(tabId!=null&&!$('accessTip').hidden)ui.closeInfo(true);
    active++;
    detecting();
    try{
      const tab=await sourceTab(tabId);
      const target=tab?.url&&!tab.discarded&&webmailTarget(new URL(tab.url).origin);
      if(retry&&(tab?.id!==retry.tabId||target?.id!==retry.provider)){
        showHint('Open the original in the selected provider and click Capture again.');
        return;
      }
      const usable=Number.isInteger(tab?.id)&&tab.id>=0&&!tab.discarded;
      if(tabId==null&&usable&&(!tab.url||(target&&!await hasProvider(target.id)))){
        if(!$('review').hidden)chooseProvider(tab.id);
        return;
      }
      if(!usable||!target){
        if(tabId!=null)return;
        showHint('No source found. Open the original in a supported tab and check SpamBeacon’s site access.');
        return;
      }
      const result=(await chrome.scripting.executeScript({target:{tabId:tab.id},func:visibleSource,args:[target,messageMaxBytes,capturePatterns]}))[0]?.result;
      if(result?.large)showError(sizeLimitError);
      else if(result?.incomplete)showError('Incomplete selection. Select the complete original message source or clear the selection and try again.');
      else if(result?.headersOnly)showError('Only headers detected. Open the complete original, including the message body.');
      else if(result?.raw)acquire(result.raw);
      // The toolbar can also just open or focus the window.
      else if(tabId==null)showHint('No source found. Open the original message source in webmail and try again.');
    }catch{
      showError('Capture failed. Reopen the original message source or use Paste source.');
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
