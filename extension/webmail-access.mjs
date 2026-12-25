import {webmailProviders} from './webmail.mjs';

// The browser owns grants. Never persist a second copy of a user's choices.
export function webmailAccess($,ui,messages,resume){
  const choices=[];
  let revision=0,pending=false,sourceId;
  async function sync(){
    const current=++revision;
    try{
      const {origins}=await chrome.permissions.getAll();
      if(current!==revision)return;
      for(const {box,access} of choices){
        const granted=access.origins.filter(origin=>origins.includes(origin)).length;
        box.checked=granted===access.origins.length;
        box.indeterminate=granted>0&&!box.checked;
        box.disabled=pending;
      }
    }catch{
      if(current!==revision)return;
      for(const {box} of choices)box.disabled=true;
      $('accessStatus').textContent='Could not check access. Review your browser’s extension settings.';
    }
  }
  async function change(access,enable,provider){
    if(pending)return;
    pending=true;
    const tabId=sourceId;
    if(provider)ui.closeInfo(true);
    for(const {box} of choices)box.disabled=true;
    $('accessStatus').textContent='';
    let granted=false;
    try{
      // Request directly within the checkbox or provider button gesture.
      granted=enable?await chrome.permissions.request(access):await chrome.permissions.remove(access);
      if(!granted){
        if(provider)messages.acquisitionHint('Access not granted. Use the toolbar icon for temporary access.');
        else $('accessStatus').textContent='Access unchanged. Check your browser’s site permissions.';
      }
    }catch{
      const text='Could not change access. Check your browser’s site permissions.';
      if(provider)messages.acquisitionError(text);
      else $('accessStatus').textContent=text;
    }finally{
      pending=false;
      await sync();
    }
    if(provider&&granted)await resume(undefined,{tabId,provider});
  }
  for(const {id,name,origins} of webmailProviders){
    if(!origins.length)continue;
    const access={origins:origins.map(origin=>origin+'/*')};
    const label=document.createElement('label'),box=document.createElement('input');
    label.className='choice';
    box.type='checkbox';
    box.id=id+'Access';
    box.disabled=true;
    box.onchange=()=>change(access,box.checked);
    label.append(box);
    label.append(name);
    $('accessChoices').append(label);
    const button=document.createElement('button');
    button.textContent=name;
    button.onclick=()=>change(access,true,id);
    $('accessButtons').append(button);
    choices.push({id,access,box,button});
  }
  chrome.permissions.onAdded.addListener(sync);
  chrome.permissions.onRemoved.addListener(sync);
  void sync();
  async function hasProvider(id){
    // A visible tab URL can come from activeTab alone. Require the saved host grants.
    const {origins}=await chrome.permissions.getAll();
    return choices.find(choice=>choice.id===id)?.access.origins.every(origin=>origins.includes(origin));
  }
  function chooseProvider(tabId){
    sourceId=tabId;
    ui.openInfo($('capture'),'access',false,choices.at(-1).button);
  }
  return {hasProvider,chooseProvider};
}
