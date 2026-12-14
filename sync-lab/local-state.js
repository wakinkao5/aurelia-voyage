// Separate database, keyed by verified UID. Never modifies the existing books store.
export function localSyncStore(uid, databaseName='aurelia-sync-lab'){
 if(typeof uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(uid))throw Error('invalid-uid')
 let conn
 function open(){
   if(!conn)conn=new Promise((resolve,reject)=>{
     const req=indexedDB.open(databaseName,1)
     req.onupgradeneeded=()=>req.result.createObjectStore('accounts')
     req.onsuccess=()=>resolve(req.result)
     req.onerror=()=>{conn=undefined;reject(req.error)}
   })
   return conn
 }
 async function run(mode,operation){
   const db=await open()
   return new Promise((resolve,reject)=>{
     const tx=db.transaction('accounts',mode),request=operation(tx.objectStore('accounts'))
     tx.oncomplete=()=>resolve(request.result)
     tx.onerror=tx.onabort=()=>reject(tx.error||request.error)
   })
 }
 async function save(value,expectedRevision){
   if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('local-revision-required')
   const db=await open()
   return new Promise((resolve,reject)=>{
     const tx=db.transaction('accounts','readwrite'),s=tx.objectStore('accounts'),r=s.get(uid)
     let saved=false
     r.onsuccess=()=>{
       const revision=r.result?.revision??0
       if(revision!==expectedRevision)return
       s.put({revision:revision+1,value},uid)
       saved=true
     }
     tx.oncomplete=()=>resolve(saved)
     tx.onerror=tx.onabort=()=>reject(tx.error||r.error)
   })
 }
 return {load:()=>run('readonly',s=>s.get(uid)),save}
}
