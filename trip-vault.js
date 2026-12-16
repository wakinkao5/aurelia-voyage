const openDatabase=()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('aurelia-trip-vault',1)
  request.onupgradeneeded=()=>{
    const db=request.result
    db.createObjectStore('credentials',{keyPath:['uid','bookId','id']}).createIndex('book',['uid','bookId'])
    db.createObjectStore('rain',{keyPath:['uid','bookId','id']})
  }
  request.onsuccess=()=>resolve(request.result)
  request.onerror=()=>reject(request.error)
})
export function tripVault(uid,bookId){
  if(!uid||!bookId)throw Error('vault-account-required')
  async function run(name,mode,operation){
    const db=await openDatabase()
    try{return await new Promise((resolve,reject)=>{
      const tx=db.transaction(name,mode)
      const request=operation(tx.objectStore(name))
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error??Error('vault-storage'))
    })}finally{db.close()}
  }
  const change=(store,record)=>run(store,'readwrite',os=>os.put({...record,uid,bookId}))
  const remove=(store,id)=>run(store,'readwrite',os=>os.delete([uid,bookId,id]))
  return {
    rain:id=>run('rain','readonly',os=>os.get([uid,bookId,id])),
    putRain:record=>change('rain',record),
    clearRain:id=>remove('rain',id)
  }
}


// Version 1 keys and stored Files are retained without migration. Exports are
// device- and account-local, including records whose original book is absent.
async function legacyRead(uid,operation){
  if(!uid)throw Error('vault-account-required')
  const db=await openDatabase()
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('credentials','readonly')
    const getResult=operation(tx.objectStore('credentials'))
    tx.oncomplete=()=>resolve(getResult())
    tx.onabort=()=>reject(tx.error??Error('vault-storage'))
  })}finally{db.close()}
}
export function legacyCredentialIndex(uid){
  return legacyRead(uid,store=>{
    const entries=[]
    const scan=store.openCursor(IDBKeyRange.bound([uid],[uid,[]],false,true))
    scan.onsuccess=()=>{
      const cur=scan.result
      if(!cur)return
      const {uid:author,bookId,id,title,date}=cur.value
      if(author===uid)entries.push({bookId,id,title,date})
      cur.continue()
    }
    return ()=>entries.sort((a,b)=>String(b.date??'').localeCompare(String(a.date??'')))
  })
}
async function recordFor(uid,bookId,id){
  const result=await legacyRead(uid,store=>{
    const request=store.get([uid,bookId,id])
    return ()=>request.result
  })
  if(!result||result.uid!==uid||!(result.file instanceof Blob))throw Error('vault-record-unavailable')
  return result
}
const safeName=(value,fallback)=>String(value||fallback).replace(/[^\p{L}\p{N} ._－-]/gu,'_').slice(0,115).replace(/^[. ]+|[. ]+$/g,'')||fallback
export async function legacyCredentialAttachment(uid,bookId,id){
  const {file}=await recordFor(uid,bookId,id)
  // Keep exact bytes, but derive a safe suffix from the original validated MIME.
  const suffix={'application/pdf':'.pdf','image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp','image/gif':'.gif'}[file.type]??'.bin'
  const original=String(file.name??'').replace(/\.[^.]+$/,'')
  return new File([file],safeName(original,'av-attachment')+suffix,{type:file.type,lastModified:file.lastModified})
}
export async function legacyCredentialBackup(uid,bookId,id){
  const {title,type,date,time,number,notes,itineraryDate,stop,file}=await recordFor(uid,bookId,id)
  const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(file)
  })
  return new File([JSON.stringify({kind:'aurelia-legacy-credential',schema:1,
    title,type,date,time,number,notes,itineraryDate,stop,
    attachment:{name:file.name,type:file.type,data}},null,2)],
    safeName(title,'av-credential')+'-backup.json',{type:'application/json'})
}
