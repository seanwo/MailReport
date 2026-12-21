// IndexedDB supports structured cloning of non-extractable Web Crypto keys.
// Both parts live in this extension's profile. This is not an OS keychain.
function record(service, action, value){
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
    const op=action==='read'?store.get(service):
      action==='write'?store.put(value,service):store.delete(service);
    tx.oncomplete=()=>resolve(op.result);
   }catch(e){reject(e)}
   finally{db.close()}
  };
 });
}

// Preserve the original Spamhaus keys across upgrades. Never fall back to another service.
function sessionId(service){
 if(service==='spamhaus')return 'apiKey';
 if(service==='spamorg')return 'spamorgApiKey';
 throw Error('Unknown service');
}

export async function readKey(service='spamhaus'){
 const id=sessionId(service);
 const apiKey=(await chrome.storage.session.get(id))[id];
 if(apiKey)return {apiKey,remember:false};
 const saved=await record(service,'read');
 if(!saved)return {remember:false};
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv},saved.key,saved.data);
 return {apiKey:new TextDecoder().decode(plain),remember:true};
}

export class IncompleteKeyMove extends Error {}

async function cleanup(remove,rollback){
 try{await remove()}
 catch(error){
  try{await rollback()}
  catch{throw new IncompleteKeyMove('Could not restore key storage')}
  throw error;
 }
}

export async function saveKey(apiKey,remember,service='spamhaus'){
 const id=sessionId(service);
 if(!apiKey)throw Error('Missing key');
 const session=chrome.storage.session;
 const previous=(await session.get(id))[id];
 // Commit the destination first. If cleanup fails, undo the new copy.
 if(remember){
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(apiKey));
  await record(service,'write',{key,iv,data});
  if(previous)await cleanup(()=>session.remove(id),()=>record(service,'delete'));
 }else{
  await session.set({[id]:apiKey});
  await cleanup(()=>record(service,'delete'),
   ()=>previous?session.set({[id]:previous}):session.remove(id));
 }
}

export async function forgetKey(service='spamhaus'){
 const id=sessionId(service);
 const results=await Promise.allSettled([chrome.storage.session.remove(id),record(service,'delete')]);
 if(results.some(r=>r.status==='rejected'))throw Error('Could not clear all key storage');
}
