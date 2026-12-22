// Minimal async IndexedDB mock. Clone records across writes and reads, including CryptoKey.
export function setupStorage(){
 const session={};
 const state={session,record:undefined,failWrite:false,failDelete:false};
 global.chrome={runtime:{onMessage:{addListener(){}}},storage:{session:{
  set:k=>Object.assign(session,k),get:()=>({...session}),remove:k=>delete session[k]
 }}};
 let created=false;
 global.indexedDB={open(name){
  state.databaseName=name;
  const db={
   close(){},
   createObjectStore(){created=true},
   transaction(){
    if(!created)throw Error('No store');
    const tx={objectStore:()=>({
     get:key=>({result:structuredClone(key==='spamhaus'?state.record:state.orgRecord)}),
     put:(value,key)=>{
      if(state.failWrite)throw Error('Write failed');
      state[key==='spamhaus'?'record':'orgRecord']=structuredClone(value);
      return {};
     },
     delete:key=>{
      if(state.failDelete)throw Error('Delete failed');
      state[key==='spamhaus'?'record':'orgRecord']=undefined;
      return {};
     }
    })};
    queueMicrotask(()=>tx.oncomplete?.());
    return tx;
   }
  };
  const req={result:db};
  queueMicrotask(()=>{if(!created)req.onupgradeneeded();req.onsuccess()});
  return req;
 }};
 return state;
}
