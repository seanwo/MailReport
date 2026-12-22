// Model only the supported credential schema. Reject other database versions,
// stores and keys instead of silently routing them to an existing credential.
export function setupStorage(){
 const session={},records=new Map();
 const state={session,records,failWrite:false,failDelete:false,
  get record(){return records.get('spamhaus')},
  get orgRecord(){return records.get('spamorg')}
 };
 global.chrome={runtime:{onMessage:{addListener(){}}},storage:{session:{
  set:k=>Object.assign(session,k),get:id=>id in session?{[id]:session[id]}:{},remove:k=>delete session[k]
 }}};
 let created=false;
 global.indexedDB={open(name,version){
  if(name!=='spambeacon-settings'||version!==1)throw Error('Unexpected database or version');
  const db={
   close(){},
   createObjectStore(store){
    if(created||store!=='credentials')throw Error('Unexpected store');
    created=true;
   },
   transaction(store,mode){
    if(!created||store!=='credentials')throw Error('No store');
    function check(key,write=false){
     if(key!=='spamhaus'&&key!=='spamorg')throw Error('Unknown credential');
     if(write&&mode!=='readwrite')throw Error('Read-only transaction');
    }
    const tx={objectStore(id){
     if(id!==store)throw Error('Store outside transaction');
     return {
      get(key){
       check(key);
       return {result:structuredClone(records.get(key))};
      },
      put(value,key){
       check(key,true);
       if(state.failWrite)throw Error('Write failed');
       records.set(key,structuredClone(value));
       return {};
      },
      delete(key){
       check(key,true);
       if(state.failDelete)throw Error('Delete failed');
       records.delete(key);
       return {};
      }
     };
    }};
    queueMicrotask(()=>{
     if(state.abortRead&&mode==='readonly'){
      tx.error=Error('Read transaction aborted');
      tx.onabort();
     }else tx.oncomplete?.();
    });
    return tx;
   }
  };
  const req={result:db};
  queueMicrotask(()=>{
   if(state.blocked)return req.onblocked();
   if(state.openError){
    req.error=state.openError;
    return req.onerror();
   }
   if(!created)req.onupgradeneeded();
   req.onsuccess();
  });
  return req;
 }};
 return state;
}
