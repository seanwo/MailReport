export async function requireConsent($){
  const key='privacyNoticeV1';
  const saved=await chrome.storage.local.get(key).catch(()=>({}));
  if(saved[key]===true)return;
  const dialog=$('firstUse'),agree=$('agreePrivacy');
  await new Promise(resolve=>{
    dialog.onclose=()=>window.close();
    $('declinePrivacy').onclick=()=>dialog.close();
    agree.onclick=async()=>{
      agree.disabled=true;
      $('declinePrivacy').disabled=true;
      dialog.oncancel=e=>e.preventDefault();
      try{
        await chrome.storage.local.set({[key]:true});
      }catch{
        $('privacyError').hidden=false;
        agree.disabled=false;
        $('declinePrivacy').disabled=false;
        dialog.oncancel=null;
        agree.focus();
        return;
      }
      dialog.onclose=null;
      dialog.close();
      resolve();
    };
    dialog.showModal();
  });
  $('capture').focus();
}
