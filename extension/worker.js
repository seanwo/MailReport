// Reuse one review window. Only a tab number crosses this channel.
const base = chrome.runtime.getURL('report.html');
let pending = Promise.resolve();
chrome.action.onClicked.addListener(tab => {
  pending = pending.catch(()=>{}).then(async()=>{
    const id=tab.id??0;
    const [win] = (await chrome.runtime.getContexts({})).filter(c=>c.documentUrl?.split('#')[0]===base);
    if(win){
      await chrome.windows.update(win.windowId,{focused:true});
      await chrome.tabs.update(win.tabId,{active:true});
      await chrome.runtime.sendMessage({capture:id}).catch(()=>{});
    }else{
      await chrome.windows.create({url:base+'#'+id,type:'popup',width:520,height:775,focused:true});
    }
  });
});
