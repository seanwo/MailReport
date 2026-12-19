// Minimal async IndexedDB mock. Clone records across writes and reads, including CryptoKey.
export function setupStorage(){
 const session={};
 const state={session,record:undefined,failWrite:false,failDelete:false};
 global.chrome={runtime:{onMessage:{addListener(){}}},storage:{session:{
  set:k=>Object.assign(session,k),get:()=>({...session}),remove:k=>delete session[k]
 }}};
 let created=false;
 global.indexedDB={open(){
  const db={
   close(){},
   createObjectStore(){created=true},
   transaction(){
    if(!created)throw Error('No store');
    const tx={objectStore:()=>({
     get:()=>({result:structuredClone(state.record)}),
     put:value=>{
      if(state.failWrite)throw Error('Write failed');
      state.record=structuredClone(value);
      return {};
     },
     delete:()=>{
      if(state.failDelete)throw Error('Delete failed');
      state.record=undefined;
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
