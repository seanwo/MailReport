// IndexedDB supports structured cloning of non-extractable Web Crypto keys.
// Both parts live in this extension's profile. This is not an OS keychain.
function record(action, value){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('mail-report-settings',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('credentials');
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(Error('Database unavailable'));
  request.onsuccess=()=>{
   const db=request.result;
   try{
    const tx=db.transaction('credentials',action==='read'?'readonly':'readwrite');
    tx.onabort=()=>reject(tx.error);
    const store=tx.objectStore('credentials');
    const op=action==='read'?store.get('spamhaus'):
      action==='write'?store.put(value,'spamhaus'):store.delete('spamhaus');
    tx.oncomplete=()=>resolve(op.result);
   }catch(e){reject(e)}
   finally{db.close()}
  };
 });
}

export async function readKey(){
 const {apiKey}=await chrome.storage.session.get('apiKey');
 if(apiKey)return {apiKey,remember:false};
 const saved=await record('read');
 if(!saved)return {remember:false};
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv},saved.key,saved.data);
 return {apiKey:new TextDecoder().decode(plain),remember:true};
}

export async function saveKey(apiKey,remember){
 if(!apiKey)throw Error('Missing key');
 if(remember){
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(apiKey));
  await chrome.storage.session.remove('apiKey');
  await record('write',{key,iv,data});
 }else{
  await record('delete');
  await chrome.storage.session.set({apiKey});
 }
}

export async function forgetKey(){
 const results=await Promise.allSettled([chrome.storage.session.remove('apiKey'),record('delete')]);
 if(results.some(r=>r.status==='rejected'))throw Error('Could not clear all key storage');
}
