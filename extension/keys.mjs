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

export class IncompleteKeyMove extends Error {
 name='IncompleteKeyMove';
}

async function stored(service){
 const id=sessionId(service);
 const [session,saved]=await Promise.all([chrome.storage.session.get(id),record(service,'read')]);
 const apiKey=session[id];
 if(saved?.pending)throw new IncompleteKeyMove();
 if(apiKey&&saved){
  // Quarantine conflicting copies left by older versions before session expiry.
  await record(service,'write',{...saved,pending:true});
  throw new IncompleteKeyMove();
 }
 return {id,apiKey,saved};
}

export async function readKey(service='spamhaus'){
 const {apiKey,saved}=await stored(service);
 if(apiKey)return {apiKey,remember:false};
 if(!saved)return {remember:false};
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv},saved.key,saved.data);
 return {apiKey:new TextDecoder().decode(plain),remember:true};
}

export async function saveKey(apiKey,remember,service='spamhaus'){
 if(!apiKey)throw Error('Missing key');
 const session=chrome.storage.session;
 const {id,apiKey:previous,saved}=await stored(service);
 let encrypted;
 if(remember){
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(apiKey));
  encrypted={key,iv,data};
  if(!previous)return record(service,'write',encrypted);
 }else if(!saved)return session.set({[id]:apiKey});

 // Mark the encrypted copy before crossing stores. An interrupted move
 // stays blocked even if the browser drops the session before the next read.
 await record(service,'write',{...(encrypted||saved),pending:true});
 let changed=false;
 try{
  if(remember)await session.remove(id);
  else await session.set({[id]:apiKey});
  changed=true;
  if(remember)await record(service,'write',encrypted);
  else await record(service,'delete');
 }catch(error){
  try{
   if(changed){
    if(previous)await session.set({[id]:previous});
    else await session.remove(id);
   }
   if(saved)await record(service,'write',saved);
   else await record(service,'delete');
  }catch{throw new IncompleteKeyMove('Could not restore key storage')}
  throw error;
 }
}

export async function forgetKey(service='spamhaus'){
 const id=sessionId(service);
 const results=await Promise.allSettled([chrome.storage.session.remove(id),record(service,'delete')]);
 if(results.some(r=>r.status==='rejected'))throw Error('Could not clear all key storage');
}
